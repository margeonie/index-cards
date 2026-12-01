/**
 * Verteilt neu importierte Karten, die alle „heute“ fällig wären, auf die nächsten Tage.
 *
 * Nur die Anzeige (`nextDue`) wird verschoben, das reguläre Fach (`anchor`) bleibt.
 * Nach dem ersten Erledigen läuft die Karte also wieder in ihrem normalen Rhythmus.
 *
 * Eine Karte wird höchstens bis zum Tag vor ihrem nächsten regulären Fach verschoben
 * (Täglich also gar nicht, Alle 2–3 Tage höchstens 1–2 Tage) und nie weiter als
 * `SPREAD_DAYS` Tage. Verteilt wird nach Minuten: Jede Karte kommt auf den Tag mit der
 * bisher geringsten Last, bei Gleichstand auf den früheren.
 */
import type { Card } from './model';
import { addDays, diffDays, nextDueAfterDone, type ISODate, type ScheduleSettings } from './schedule';

export const SPREAD_DAYS = 7;

export function spreadNewCards(
  newCards: readonly Card[],
  otherCards: readonly Card[],
  today: ISODate,
  settings: ScheduleSettings,
): Card[] {
  // Last pro Tag (in Minuten) durch alle Karten, die nicht verteilt werden
  const load = new Array<number>(SPREAD_DAYS).fill(0);
  const count = new Array<number>(SPREAD_DAYS).fill(0);
  // Bucht eine Karte an allen Tagen im Zeitraum, an denen sie fällig ist – ab `firstDay`,
  // dann jeweils im regulären Rhythmus (Täglich also an jedem Tag).
  const book = (card: Card, firstDay: number) => {
    let day = firstDay;
    let date = addDays(today, day);
    while (day >= 0 && day < SPREAD_DAYS) {
      load[day] += card.minutes;
      count[day]++;
      date = nextDueAfterDone({ ...card, anchor: date }, date, settings);
      day = diffDays(today, date);
    }
  };

  const candidates: { card: Card; maxOffset: number }[] = [];
  const fixed: Card[] = [];

  for (const card of newCards) {
    if (card.active && card.nextDue === today) {
      const nextSlot = nextDueAfterDone(card, today, settings);
      const maxOffset = Math.min(diffDays(today, nextSlot) - 1, SPREAD_DAYS - 1);
      if (maxOffset > 0) {
        candidates.push({ card, maxOffset });
        continue;
      }
    }
    fixed.push(card);
  }

  for (const card of [...otherCards, ...fixed]) {
    if (card.active) book(card, Math.max(0, diffDays(today, card.nextDue)));
  }

  // Am stärksten eingeschränkte Karten zuerst, dann die längsten
  candidates.sort((a, b) => a.maxOffset - b.maxOffset || b.card.minutes - a.card.minutes);

  const moved = new Map<string, ISODate>();
  for (const { card, maxOffset } of candidates) {
    let best = 0;
    for (let day = 1; day <= maxOffset; day++) {
      if (load[day] < load[best] || (load[day] === load[best] && count[day] < count[best])) best = day;
    }
    book(card, best);
    moved.set(card.id, addDays(today, best));
  }

  return newCards.map((card) => {
    const due = moved.get(card.id);
    return due ? { ...card, nextDue: due } : card;
  });
}
