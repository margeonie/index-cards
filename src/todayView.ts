/**
 * Bildschirm „Heute“: Kartenstapel, Wischgesten, Buttons, Rückgängig-Leiste.
 */
import { completeCard, postponeCard, undoAction, type UndoToken } from './actions';
import { backupAgeText, needsBackupReminder } from './backup';
import { canShareFiles, exportBackupFile } from './backupUi';
import { db, getLastBackup } from './db';
import type { Card } from './model';
import { todayISO } from './schedule';
import { attachSwipe, flyOut } from './swipe';
import { buildToday, overdueText, SLOTS, summaryText, type TodayItem } from './today';
import { el, formatLong, formatShort, frequencyClass, plural } from './ui';

const UNDO_MS = 5000;

let undoState: { token: UndoToken; timer: number } | null = null;
let undoBar: HTMLElement | null = null;

function undoMessage(token: UndoToken): string {
  const title = `„${token.before.title}“`;
  switch (token.kind) {
    case 'done':
      return `${title} erledigt · wieder am ${formatShort(token.after.nextDue)}`;
    case 'morning':
      return `${title}: morgens erledigt, abends noch einmal`;
    case 'postponed':
      return `${title} auf morgen verschoben`;
  }
}

function hideUndo(): void {
  if (undoState) clearTimeout(undoState.timer);
  undoState = null;
  if (undoBar) undoBar.hidden = true;
}

function showUndo(token: UndoToken, rerender: () => Promise<void>): void {
  if (!undoBar) {
    undoBar = el('div', { className: 'undo-bar', role: 'status', hidden: true });
    document.body.append(undoBar);
  }
  hideUndo();
  const button = el('button', { className: 'undo-button', type: 'button' }, 'Rückgängig');
  button.addEventListener('click', async () => {
    const current = undoState?.token;
    hideUndo();
    if (current) {
      await undoAction(current);
      await rerender();
    }
  });
  undoBar.replaceChildren(el('span', { className: 'undo-text' }, undoMessage(token)), button);
  undoBar.hidden = false;
  undoState = { token, timer: window.setTimeout(hideUndo, UNDO_MS) };
}

function detailsBlock(card: Card): HTMLElement {
  const rows: [string, string][] = [
    ['Rhythmus', `${card.frequency} · ${card.when}`],
    ['Reguläres Fach', formatShort(card.anchor)],
  ];
  if (card.lastDone) rows.push(['Zuletzt erledigt', formatShort(card.lastDone)]);
  if (card.postponedCount > 0) rows.push(['Verschoben', plural(card.postponedCount, 'Mal', 'Mal')]);

  return el(
    'div',
    { className: 'card-details', hidden: true },
    card.notes && el('p', { className: 'card-notes' }, card.notes),
    el('dl', {}, ...rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])),
  );
}

function renderCard(item: TodayItem, today: string, rerender: () => Promise<void>): HTMLElement {
  const { card } = item;
  const details = detailsBlock(card);
  const titleId = `t-${card.id}`;

  const toggle = el(
    'button',
    { className: 'card-toggle', type: 'button', ariaExpanded: 'false' },
    el('span', { className: 'card-title', id: titleId }, card.title),
  );
  toggle.setAttribute('aria-controls', `d-${card.id}`);
  details.id = `d-${card.id}`;

  const meta = [`${card.minutes} Min`, card.area].filter(Boolean).join(' · ');
  const flags = el(
    'div',
    { className: 'card-flags' },
    el('span', { className: 'freq-badge' }, card.frequency),
    item.overdueDays > 0 && el('span', { className: 'overdue' }, overdueText(item.overdueDays)),
    item.part === 'morning' && el('span', { className: 'flag' }, '1 von 2 · morgens'),
    item.part === 'evening' && el('span', { className: 'flag' }, '2 von 2 · abends'),
    card.postponedCount > 0 && el('span', { className: 'flag' }, `${card.postponedCount}× verschoben`),
    card.notes && el('span', { className: 'flag', ariaHidden: 'true' }, 'Notiz'),
  );

  const laterButton = el('button', { className: 'action later', type: 'button' }, '→ Morgen');
  const doneButton = el('button', { className: 'action done', type: 'button' }, '✓ Erledigt');
  laterButton.setAttribute('aria-label', `${card.title} auf morgen verschieben`);
  doneButton.setAttribute('aria-label', `${card.title} erledigt`);

  const cardEl = el(
    'div',
    { className: `card ${frequencyClass(card.frequency)}` },
    flags,
    toggle,
    el('p', { className: 'card-meta' }, meta),
    details,
    el('div', { className: 'card-actions' }, laterButton, doneButton),
  );

  const wrapper = el(
    'article',
    { className: 'swipe' },
    el(
      'div',
      { className: 'swipe-bg', ariaHidden: 'true' },
      el('span', { className: 'bg-done' }, '✓ Erledigt'),
      el('span', { className: 'bg-later' }, 'Morgen →'),
    ),
    cardEl,
  );
  wrapper.setAttribute('aria-labelledby', titleId);

  const toggleDetails = () => {
    const open = details.hidden !== false;
    details.hidden = !open;
    toggle.ariaExpanded = String(open);
    cardEl.classList.toggle('open', open);
  };

  let busy = false;
  const run = async (action: 'done' | 'later') => {
    if (busy) return;
    busy = true;
    try {
      const token = action === 'done' ? await completeCard(card.id, today) : await postponeCard(card.id, today);
      await rerender();
      showUndo(token, rerender);
    } catch (e) {
      busy = false;
      alert(`Das hat nicht geklappt: ${(e as Error).message}`);
      await rerender();
    }
  };

  toggle.addEventListener('click', toggleDetails);
  doneButton.addEventListener('click', () => flyOut(wrapper, cardEl, 'right').then(() => run('done')));
  laterButton.addEventListener('click', () => flyOut(wrapper, cardEl, 'left').then(() => run('later')));
  attachSwipe(wrapper, cardEl, {
    onRight: () => run('done'),
    onLeft: () => run('later'),
    onTap: toggleDetails,
  });

  return wrapper;
}

function section(title: string, items: TodayItem[], today: string, rerender: () => Promise<void>, extraClass = ''): HTMLElement | null {
  if (items.length === 0) return null;
  return el(
    'section',
    { className: `today-group ${extraClass}` },
    el('h2', {}, title, el('span', { className: 'group-count' }, ` · ${items.length}`)),
    ...items.map((item) => renderCard(item, today, rerender)),
  );
}

export async function renderToday(root: HTMLElement): Promise<void> {
  const rerender = () => renderToday(root);
  const today = todayISO();
  const view = buildToday(await db.cards.toArray(), today);
  const total = await db.cards.count();

  const header = el(
    'header',
    { className: 'today-header' },
    el('h1', {}, 'Heute'),
    el('p', { className: 'today-date' }, formatLong(today)),
    el('p', { className: 'today-summary' }, summaryText(view)),
  );

  const groups = [
    section('Überfällig', view.overdue, today, rerender, 'overdue-group'),
    ...SLOTS.map((slot) => section(slot, view.groups[slot], today, rerender)),
  ].filter((s): s is HTMLElement => s !== null);

  let empty: HTMLElement | null = null;
  if (view.count === 0) {
    empty =
      total === 0
        ? el(
            'div',
            { className: 'empty' },
            el('p', {}, 'Noch keine Karten.'),
            el('a', { className: 'button primary', href: '#/einstellungen' }, 'Aufgaben importieren'),
          )
        : el('div', { className: 'empty' }, el('p', { className: 'empty-big' }, '✓'), el('p', {}, 'Alles erledigt für heute.'));
  }

  const reminder = await backupReminder(today, total, rerender);
  root.replaceChildren(header, ...(reminder ? [reminder] : []), ...groups, ...(empty ? [empty] : []));
}

/** Beim Verlassen der Ansicht die Rückgängig-Leiste ausblenden. */
export function leaveToday(): void {
  hideUndo();
}

/** Hinweis, wenn das letzte Backup älter als 14 Tage ist. „Später“ blendet ihn für heute aus. */
async function backupReminder(today: string, cardCount: number, rerender: () => Promise<void>): Promise<HTMLElement | null> {
  const lastBackup = await getLastBackup();
  const snoozed = (await db.meta.get('backupReminderSnoozed'))?.value;
  if (snoozed === today || !needsBackupReminder(lastBackup, today, cardCount)) return null;

  const status = el('p', {}, `${backupAgeText(lastBackup, today)}. Sichere deine Karten, damit nichts verloren geht.`);
  const save = el('button', { type: 'button', className: 'button' }, 'Jetzt sichern');
  const later = el('button', { type: 'button', className: 'undo-button reminder-later' }, 'Später');

  save.addEventListener('click', async () => {
    try {
      if (await exportBackupFile(canShareFiles() ? 'share' : 'download')) await rerender();
    } catch (e) {
      status.textContent = `Export fehlgeschlagen: ${(e as Error).message}`;
    }
  });
  later.addEventListener('click', async () => {
    await db.meta.put({ key: 'backupReminderSnoozed', value: today });
    await rerender();
  });

  return el('aside', { className: 'reminder', role: 'note' }, status, el('div', { className: 'reminder-actions' }, later, save));
}
