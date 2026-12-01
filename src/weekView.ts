/**
 * Bildschirm „Woche“: 7 Fächer mit Anzahl und Minuten, Karten per Drag & Drop
 * (oder per Datumsfeld) auf einen anderen Tag legen.
 */
import { moveCard } from './actions';
import { db, getSettings } from './db';
import { attachDrag } from './dragDrop';
import { addDays, diffDays, todayISO } from './schedule';
import { overdueText } from './today';
import { el, formatShort, frequencyClass, plural } from './ui';
import { showUndo } from './undoBar';
import { buildWeek, type WeekDay, type WeekItem } from './week';

/** Erster Tag der angezeigten Woche, relativ zu heute (0, 7, 14 …). */
let offset = 0;

function dayLabel(date: string, today: string): string {
  const d = diffDays(today, date);
  if (d === 0) return `Heute · ${formatShort(date)}`;
  if (d === 1) return `Morgen · ${formatShort(date)}`;
  return formatShort(date);
}

function renderItem(item: WeekItem, day: WeekDay, today: string, rerender: () => Promise<void>): HTMLElement {
  const { card } = item;
  const meta = [`${card.minutes} Min`, card.area].filter(Boolean).join(' · ');

  const chip = el(
    'li',
    { className: `week-card ${frequencyClass(card.frequency)}${item.projected ? ' projected' : ''}` },
    el(
      'div',
      { className: 'week-card-main' },
      el('span', { className: 'week-card-title' }, card.title),
      el(
        'span',
        { className: 'week-card-meta' },
        item.projected ? `↻ ${meta}` : meta,
        item.overdueDays > 0 && el('span', { className: 'overdue' }, overdueText(item.overdueDays)),
      ),
    ),
  );

  if (item.projected) {
    chip.title = `${card.frequency}: vorausberechnet. Verschieben geht beim nächsten echten Termin.`;
    return chip;
  }

  // Echter Termin: Ziehen oder per Datumsfeld verschieben
  const move = async (date: string) => {
    try {
      const token = await moveCard(card.id, date, today);
      await rerender();
      showUndo(token, rerender);
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const dateInput = el('input', { type: 'date', min: today, value: card.nextDue < today ? today : card.nextDue });
  dateInput.setAttribute('aria-label', `${card.title} verschieben auf`);
  dateInput.addEventListener('change', () => {
    if (dateInput.value && dateInput.value !== card.nextDue) void move(dateInput.value);
  });
  const details = el(
    'div',
    { className: 'week-card-details', hidden: true },
    el('label', {}, 'Verschieben auf ', dateInput),
    el('p', { className: 'hint' }, `${card.frequency} · ${card.when}. Danach geht es im normalen Rhythmus weiter.`),
  );
  const toggle = el('button', { type: 'button', className: 'week-card-toggle', ariaExpanded: 'false' }, '⋯');
  toggle.setAttribute('aria-label', `${card.title}: Details und verschieben`);
  const flip = () => {
    const open = details.hidden !== false;
    details.hidden = !open;
    toggle.ariaExpanded = String(open);
  };
  toggle.addEventListener('click', flip);
  chip.querySelector('.week-card-main')!.addEventListener('click', flip);
  chip.append(toggle, details);
  chip.classList.add('draggable');

  attachDrag(chip, { currentDate: day.date, onDrop: (date) => void move(date) });
  return chip;
}

export async function renderWeek(root: HTMLElement): Promise<void> {
  const rerender = () => renderWeek(root);
  const today = todayISO();
  const start = addDays(today, offset);
  const days = buildWeek(await db.cards.toArray(), start, today, await getSettings());

  const maxMinutes = Math.max(30, ...days.map((d) => d.minutes));
  const totalCount = days.reduce((s, d) => s + d.count, 0);
  const totalMinutes = days.reduce((s, d) => s + d.minutes, 0);

  const prev = el('button', { type: 'button', className: 'button secondary small', disabled: offset === 0 }, '‹ Früher');
  const next = el('button', { type: 'button', className: 'button secondary small' }, 'Später ›');
  prev.addEventListener('click', () => {
    offset = Math.max(0, offset - 7);
    void rerender();
  });
  next.addEventListener('click', () => {
    offset += 7;
    void rerender();
  });

  const header = el(
    'header',
    { className: 'today-header' },
    el('h1', {}, 'Woche'),
    el('p', { className: 'today-date' }, `${formatShort(days[0].date)} – ${formatShort(days[6].date)}`),
    el('p', { className: 'today-summary' }, `${plural(totalCount, 'Termin', 'Termine')} · ca. ${totalMinutes} Min`),
    el('p', { className: 'hint' }, 'Zum Verschieben eine Karte gedrückt halten und auf einen anderen Tag ziehen – oder auf ⋯ tippen.'),
    el('div', { className: 'week-nav' }, prev, next),
  );

  const dayEls = days.map((day) => {
    const load = el('div', { className: 'load-bar' }, el('span', {}));
    (load.firstChild as HTMLElement).style.width = `${Math.round((day.minutes / maxMinutes) * 100)}%`;
    return el(
      'section',
      { className: `week-day${day.date === today ? ' is-today' : ''}`, dataset: { dropDate: day.date } },
      el(
        'h2',
        {},
        el('span', {}, dayLabel(day.date, today)),
        el('span', { className: 'week-day-sum' }, day.count === 0 ? 'frei' : `${day.count} · ${day.minutes} Min`),
      ),
      load,
      day.items.length > 0
        ? el('ul', { className: 'week-cards' }, ...day.items.map((item) => renderItem(item, day, today, rerender)))
        : el('p', { className: 'week-empty' }, 'Keine Karten'),
    );
  });

  root.replaceChildren(header, ...dayEls);
}
