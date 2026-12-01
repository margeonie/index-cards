/**
 * Wochenansicht: welche Karten an welchem Tag fällig sind. Reine Funktion.
 *
 * Neben dem tatsächlichen nächsten Fach (`nextDue`, verschiebbar) werden die weiteren
 * Termine im Zeitraum vorausberechnet („projiziert“), z. B. Täglich an jedem Tag.
 * So zeigt die Woche die echte Last pro Tag.
 */
import type { Card } from './model';
import { addDays, FREQUENCIES, nextDueAfterDone, overdueDays, type ISODate, type ScheduleSettings } from './schedule';

export interface WeekItem {
  card: Card;
  /** true = vorausberechneter späterer Termin (nicht verschiebbar). */
  projected: boolean;
  /** > 0, wenn die Karte überfällig ist (nur am heutigen Tag). */
  overdueDays: number;
}

export interface WeekDay {
  date: ISODate;
  items: WeekItem[];
  count: number;
  minutes: number;
}

const order = (a: WeekItem, b: WeekItem) =>
  Number(a.projected) - Number(b.projected) ||
  b.overdueDays - a.overdueDays ||
  FREQUENCIES.indexOf(a.card.frequency) - FREQUENCIES.indexOf(b.card.frequency) ||
  a.card.title.localeCompare(b.card.title, 'de');

export function buildWeek(
  cards: readonly Card[],
  start: ISODate,
  today: ISODate,
  settings: ScheduleSettings,
  length = 7,
): WeekDay[] {
  const days: WeekDay[] = Array.from({ length }, (_, i) => ({ date: addDays(start, i), items: [], count: 0, minutes: 0 }));
  const end = addDays(start, length); // exklusiv
  const put = (date: ISODate, item: WeekItem) => {
    if (date < start || date >= end) return;
    const day = days.find((d) => d.date === date)!;
    day.items.push(item);
    day.count++;
    day.minutes += item.card.minutes;
  };

  for (const card of cards) {
    if (!card.active) continue;
    // Überfällige Karten stehen heute im Fach
    const first = card.nextDue < today ? today : card.nextDue;
    put(first, { card, projected: false, overdueDays: overdueDays(card, today) });

    // Weitere Termine, als würde die Karte jeweils am Fälligkeitstag erledigt
    let date = first;
    let anchor = card.anchor;
    for (let guard = 0; guard < 400; guard++) {
      const next = nextDueAfterDone({ ...card, anchor }, date, settings);
      if (next >= end) break;
      put(next, { card, projected: true, overdueDays: 0 });
      date = next;
      anchor = next;
    }
  }

  for (const day of days) day.items.sort(order);
  return days;
}
