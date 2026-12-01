/** Filter für „Alle Karten“. Reine Funktionen. */
import type { Card } from './model';
import { FREQUENCIES, type Frequency } from './schedule';

export interface CardFilter {
  query: string;
  area: string; // '' = alle
  frequency: Frequency | '';
  status: 'all' | 'active' | 'inactive';
}

export const EMPTY_FILTER: CardFilter = { query: '', area: '', frequency: '', status: 'all' };

const norm = (s: string) => s.toLocaleLowerCase('de').normalize('NFC');

export function filterCards(cards: readonly Card[], filter: CardFilter): Card[] {
  const q = norm(filter.query.trim());
  return cards
    .filter(
      (c) =>
        (filter.status === 'all' || c.active === (filter.status === 'active')) &&
        (!filter.area || c.area === filter.area) &&
        (!filter.frequency || c.frequency === filter.frequency) &&
        (!q || norm(c.title).includes(q) || norm(c.notes).includes(q)),
    )
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) ||
        a.nextDue.localeCompare(b.nextDue) ||
        a.title.localeCompare(b.title, 'de'),
    );
}

/** Vorhandene Bereiche, alphabetisch (leere ausgelassen). */
export function listAreas(cards: readonly Card[]): string[] {
  return [...new Set(cards.map((c) => c.area).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));
}

/** Vorhandene Häufigkeiten in der üblichen Reihenfolge. */
export function listFrequencies(cards: readonly Card[]): Frequency[] {
  const present = new Set(cards.map((c) => c.frequency));
  return FREQUENCIES.filter((f) => present.has(f));
}
