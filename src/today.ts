/**
 * Zusammenstellung der Heute-Ansicht. Reine Funktion, ohne DOM und Datenbank.
 */
import type { Card } from './model';
import { FREQUENCIES, overdueDays, type ISODate } from './schedule';

export type Slot = 'Morgens' | 'Jederzeit' | 'Abends';
export const SLOTS: readonly Slot[] = ['Morgens', 'Jederzeit', 'Abends'];

export interface TodayItem {
  card: Card;
  /** > 0, wenn die Karte überfällig ist. */
  overdueDays: number;
  /** Bei „Morgens & abends“: welcher Teil gerade dran ist. */
  part?: 'morning' | 'evening';
}

export interface TodayView {
  overdue: TodayItem[];
  groups: Record<Slot, TodayItem[]>;
  count: number;
  minutes: number;
}

/** Für den Tagesabschnitt zählt „Wann“ nur bei Täglich / Alle 2–3 Tage (dort ist es eine Tageszeit). */
function slotOf(card: Card, today: ISODate): { slot: Slot; part?: TodayItem['part'] } {
  if (card.frequency !== 'Täglich' && card.frequency !== 'Alle 2–3 Tage') return { slot: 'Jederzeit' };
  switch (card.when) {
    case 'Morgens':
      return { slot: 'Morgens' };
    case 'Abends':
      return { slot: 'Abends' };
    case 'Morgens & abends':
      return card.morningDone === today ? { slot: 'Abends', part: 'evening' } : { slot: 'Morgens', part: 'morning' };
    default:
      return { slot: 'Jederzeit' };
  }
}

const byFrequencyThenTitle = (a: TodayItem, b: TodayItem) =>
  FREQUENCIES.indexOf(a.card.frequency) - FREQUENCIES.indexOf(b.card.frequency) ||
  a.card.title.localeCompare(b.card.title, 'de');

export function buildToday(cards: readonly Card[], today: ISODate): TodayView {
  const view: TodayView = { overdue: [], groups: { Morgens: [], Jederzeit: [], Abends: [] }, count: 0, minutes: 0 };

  for (const card of cards) {
    if (!card.active || card.nextDue > today) continue;
    const days = overdueDays(card, today);
    view.count++;
    view.minutes += card.minutes;
    if (days > 0) {
      view.overdue.push({ card, overdueDays: days });
    } else {
      const { slot, part } = slotOf(card, today);
      view.groups[slot].push(part ? { card, overdueDays: 0, part } : { card, overdueDays: 0 });
    }
  }

  view.overdue.sort((a, b) => b.overdueDays - a.overdueDays || byFrequencyThenTitle(a, b));
  for (const slot of SLOTS) view.groups[slot].sort(byFrequencyThenTitle);
  return view;
}

/** „7 Karten · ca. 65 Min“ */
export function summaryText(view: Pick<TodayView, 'count' | 'minutes'>): string {
  if (view.count === 0) return 'Keine Karten mehr für heute';
  return `${view.count} ${view.count === 1 ? 'Karte' : 'Karten'} · ca. ${view.minutes} Min`;
}

export function overdueText(days: number): string {
  return days === 1 ? 'überfällig seit 1 Tag' : `überfällig seit ${days} Tagen`;
}
