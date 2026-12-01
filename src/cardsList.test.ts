import { describe, expect, it } from 'vitest';
import { EMPTY_FILTER, filterCards, listAreas, listFrequencies } from './cardsList';
import type { Card } from './model';

const base: Omit<Card, 'id' | 'title'> = {
  frequency: 'Wöchentlich', when: 'Fr', minutes: 10, area: 'Küche', notes: '', active: true,
  nextDue: '2026-12-04', anchor: '2026-12-04', postponedCount: 0,
};
const cards: Card[] = [
  { ...base, id: '1', title: 'Herd putzen', nextDue: '2026-12-05' },
  { ...base, id: '2', title: 'Bad putzen', area: 'Bad', frequency: 'Alle 2 Wochen' },
  { ...base, id: '3', title: 'Fenster', area: 'Ganze Wohnung', frequency: 'Halbjährlich', active: false, notes: 'innen und außen' },
  { ...base, id: '4', title: 'Abfluss', area: 'Bad', frequency: 'Monatlich', nextDue: '2026-12-01' },
];
const ids = (cs: Card[]) => cs.map((c) => c.id);

describe('filterCards', () => {
  it('ohne Filter: aktive zuerst, dann nach Fälligkeit', () => {
    expect(ids(filterCards(cards, EMPTY_FILTER))).toEqual(['4', '2', '1', '3']);
  });
  it('nach Bereich, Häufigkeit, Status', () => {
    expect(ids(filterCards(cards, { ...EMPTY_FILTER, area: 'Bad' }))).toEqual(['4', '2']);
    expect(ids(filterCards(cards, { ...EMPTY_FILTER, frequency: 'Monatlich' }))).toEqual(['4']);
    expect(ids(filterCards(cards, { ...EMPTY_FILTER, status: 'inactive' }))).toEqual(['3']);
    expect(ids(filterCards(cards, { ...EMPTY_FILTER, status: 'active', area: 'Bad', frequency: 'Alle 2 Wochen' }))).toEqual(['2']);
  });
  it('Suche in Titel und Notizen, ohne Groß-/Kleinschreibung', () => {
    expect(ids(filterCards(cards, { ...EMPTY_FILTER, query: 'PUTZEN' }))).toEqual(['2', '1']);
    expect(ids(filterCards(cards, { ...EMPTY_FILTER, query: 'außen' }))).toEqual(['3']);
  });
});

describe('Listen für die Filter', () => {
  it('Bereiche alphabetisch, Häufigkeiten in fester Reihenfolge', () => {
    expect(listAreas(cards)).toEqual(['Bad', 'Ganze Wohnung', 'Küche']);
    expect(listFrequencies(cards)).toEqual(['Wöchentlich', 'Alle 2 Wochen', 'Monatlich', 'Halbjährlich']);
  });
});
