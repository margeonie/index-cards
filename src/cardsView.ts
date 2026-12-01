/**
 * Bildschirm „Alle Karten“: filtern, aktiv/inaktiv schalten, Fälligkeit manuell setzen.
 */
import { moveCard, setCardActive } from './actions';
import { EMPTY_FILTER, filterCards, listAreas, listFrequencies, type CardFilter } from './cardsList';
import { db } from './db';
import type { Card } from './model';
import { overdueDays, todayISO, type Frequency } from './schedule';
import { overdueText } from './today';
import { el, formatShort, frequencyClass, plural } from './ui';
import { showUndo } from './undoBar';

/** Filter bleibt beim Neuzeichnen und Wechseln der Ansicht erhalten. */
let filter: CardFilter = { ...EMPTY_FILTER };
const open = new Set<string>();

function dueText(card: Card, today: string): string {
  if (!card.active) return `inaktiv · Fach ${formatShort(card.nextDue)}`;
  const days = overdueDays(card, today);
  if (days > 0) return overdueText(days);
  if (card.nextDue === today) return 'heute fällig';
  return `fällig ${formatShort(card.nextDue)}`;
}

function renderRow(card: Card, today: string, rerender: () => Promise<void>): HTMLElement {
  const run = async (action: () => ReturnType<typeof moveCard>) => {
    try {
      const token = await action();
      await rerender();
      showUndo(token, rerender);
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const toggle = el('input', { type: 'checkbox', checked: card.active, className: 'switch' });
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-label', `${card.title} aktiv`);
  toggle.addEventListener('change', () => void run(() => setCardActive(card.id, toggle.checked, today)));

  const dateInput = el('input', { type: 'date', min: today, value: card.nextDue < today ? today : card.nextDue, disabled: !card.active });
  dateInput.setAttribute('aria-label', `${card.title} fällig am`);
  dateInput.addEventListener('change', () => {
    if (dateInput.value && dateInput.value !== card.nextDue) void run(() => moveCard(card.id, dateInput.value, today));
  });

  const details = el(
    'div',
    { className: 'row-details', hidden: !open.has(card.id) },
    card.notes && el('p', { className: 'card-notes' }, card.notes),
    el(
      'dl',
      {},
      el('dt', {}, 'Rhythmus'),
      el('dd', {}, `${card.frequency} · ${card.when}`),
      el('dt', {}, 'Reguläres Fach'),
      el('dd', {}, formatShort(card.anchor)),
      ...(card.lastDone ? [el('dt', {}, 'Zuletzt erledigt'), el('dd', {}, formatShort(card.lastDone))] : []),
    ),
    el('label', { className: 'field' }, 'Fällig am (einmalig, Rhythmus bleibt)', dateInput),
  );

  const titleButton = el(
    'button',
    { type: 'button', className: 'row-toggle', ariaExpanded: String(open.has(card.id)) },
    el('span', { className: 'row-title' }, card.title),
    el('span', { className: 'row-meta' }, [card.frequency, card.when, `${card.minutes} Min`, card.area].filter(Boolean).join(' · ')),
    el('span', { className: `row-due${overdueDays(card, today) > 0 && card.active ? ' overdue-text' : ''}` }, dueText(card, today)),
  );
  titleButton.addEventListener('click', () => {
    const show = details.hidden !== false;
    details.hidden = !show;
    titleButton.ariaExpanded = String(show);
    if (show) open.add(card.id);
    else open.delete(card.id);
  });

  return el(
    'li',
    { className: `card-row ${frequencyClass(card.frequency)}${card.active ? '' : ' inactive'}` },
    el('div', { className: 'row-head' }, titleButton, el('label', { className: 'switch-label' }, toggle)),
    details,
  );
}

function select<T extends string>(id: string, label: string, value: T, options: [T, string][], onChange: (v: T) => void) {
  const s = el('select', { id }, ...options.map(([v, text]) => el('option', { value: v, textContent: text })));
  s.value = value;
  s.addEventListener('change', () => onChange(s.value as T));
  return el('label', { className: 'field', htmlFor: id }, label, s);
}

export async function renderCards(root: HTMLElement): Promise<void> {
  const rerender = () => renderCards(root);
  const today = todayISO();
  const cards = await db.cards.toArray();
  const shown = filterCards(cards, filter);
  const activeCount = cards.filter((c) => c.active).length;

  const list = el('ul', { className: 'card-list' }, ...shown.map((c) => renderRow(c, today, rerender)));
  const countLine = el('p', { className: 'hint', role: 'status' }, `${plural(shown.length, 'Karte', 'Karten')} angezeigt`);

  const update = (patch: Partial<CardFilter>) => {
    filter = { ...filter, ...patch };
    void rerender();
  };

  const search = el('input', { type: 'search', id: 'card-search', value: filter.query, placeholder: 'Titel oder Notiz' });
  // Beim Tippen nur die Liste neu aufbauen, damit das Suchfeld den Fokus behält
  search.addEventListener('input', () => {
    filter = { ...filter, query: search.value };
    const next = filterCards(cards, filter);
    list.replaceChildren(...next.map((c) => renderRow(c, today, rerender)));
    countLine.textContent = `${plural(next.length, 'Karte', 'Karten')} angezeigt`;
  });

  const filters = el(
    'details',
    { className: 'filters', open: filter.area !== '' || filter.frequency !== '' || filter.status !== 'all' },
    el('summary', {}, 'Filter'),
    select<string>('f-area', 'Bereich', filter.area, [['', 'Alle Bereiche'], ...listAreas(cards).map((a): [string, string] => [a, a])], (v) => update({ area: v })),
    select<Frequency | ''>('f-freq', 'Häufigkeit', filter.frequency, [['', 'Alle Häufigkeiten'], ...listFrequencies(cards).map((f): [Frequency, string] => [f, f])], (v) => update({ frequency: v })),
    select<CardFilter['status']>('f-status', 'Status', filter.status, [['all', 'Aktive und inaktive'], ['active', 'Nur aktive'], ['inactive', 'Nur inaktive']], (v) => update({ status: v })),
    el('button', { type: 'button', className: 'button secondary small', onclick: () => update({ ...EMPTY_FILTER }) }, 'Filter zurücksetzen'),
  );

  root.replaceChildren(
    el(
      'header',
      { className: 'today-header' },
      el('h1', {}, 'Alle Karten'),
      el('p', { className: 'today-summary' }, `${cards.length} Karten · ${activeCount} aktiv`),
    ),
    el('label', { className: 'field', htmlFor: 'card-search' }, 'Suchen', search),
    filters,
    countLine,
    cards.length === 0
      ? el('div', { className: 'empty' }, el('p', {}, 'Noch keine Karten.'), el('a', { className: 'button primary', href: '#/einstellungen' }, 'Aufgaben importieren'))
      : list,
  );
}
