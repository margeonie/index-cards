import { describe, expect, it } from 'vitest';
import type { Card } from './model';
import type { Frequency } from './schedule';
import { buildWeek } from './week';

const S = { intervalDays: 2, monthlyMode: 'fixedDays' } as const;
const TODAY = '2026-12-01'; // Di
let n = 0;
function card(frequency: Frequency, when: string, nextDue: string, extra: Partial<Card> = {}): Card {
  n++;
  return { id: `c${n}`, title: `Karte ${n}`, frequency, when, minutes: 10, area: '', notes: '', active: true,
    nextDue, anchor: nextDue, postponedCount: 0, ...extra };
}
const titlesPerDay = (days: ReturnType<typeof buildWeek>) => days.map((d) => d.items.map((i) => `${i.card.title}${i.projected ? '*' : ''}`));

describe('buildWeek', () => {
  it('7 Tage ab Start', () => {
    const days = buildWeek([], TODAY, TODAY, S);
    expect(days.map((d) => d.date)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07']);
  });

  it('Täglich steht an jedem Tag, ab dem zweiten Tag als vorausberechnet', () => {
    const days = buildWeek([card('Täglich', 'Morgens', TODAY, { title: 'T' })], TODAY, TODAY, S);
    expect(titlesPerDay(days)).toEqual([['T'], ['T*'], ['T*'], ['T*'], ['T*'], ['T*'], ['T*']]);
  });

  it('Alle 2–3 Tage alle 2 Tage; Wöchentlich einmal', () => {
    const days = buildWeek(
      [card('Alle 2–3 Tage', 'Abends', TODAY, { title: 'Z' }), card('Wöchentlich', 'Fr', '2026-12-04', { title: 'W' })],
      TODAY, TODAY, S,
    );
    expect(titlesPerDay(days)).toEqual([['Z'], [], ['Z*'], ['W'], ['Z*'], [], ['Z*']]);
  });

  it('überfällige Karten stehen heute, danach im normalen Rhythmus', () => {
    const days = buildWeek([card('Wöchentlich', 'Sa', '2026-11-28', { title: 'S' })], TODAY, TODAY, S);
    expect(days[0].items).toMatchObject([{ projected: false, overdueDays: 3 }]);
    // erledigt heute (Di) → nächster Samstag
    expect(titlesPerDay(days)[4]).toEqual(['S*']);
  });

  it('verschobene Karte: nextDue zählt, danach Rhythmus vom Anker', () => {
    // Alle 2 Wochen Fr, Anker 27.11., auf Mi 2.12. verschoben
    const c = card('Alle 2 Wochen', 'Fr', '2026-12-02', { anchor: '2026-11-27', title: 'B' });
    const days = buildWeek([c], TODAY, TODAY, S);
    expect(titlesPerDay(days)[1]).toEqual(['B']);
    // nächstes Rasterfach nach dem Anker 27.11. wäre 11.12. → nicht in dieser Woche
    expect(days.flatMap((d) => d.items)).toHaveLength(1);
  });

  it('Anzahl und Minuten pro Tag; inaktive Karten zählen nicht', () => {
    const days = buildWeek(
      [card('Täglich', 'Morgens', TODAY, { minutes: 5 }), card('Monatlich', 'Woche 1', TODAY, { minutes: 30 }), card('Täglich', 'Abends', TODAY, { active: false })],
      TODAY, TODAY, S,
    );
    expect(days[0]).toMatchObject({ count: 2, minutes: 35 });
    expect(days[1]).toMatchObject({ count: 1, minutes: 5 });
  });

  it('spätere Woche: Termine werden bis dorthin fortgeschrieben', () => {
    const days = buildWeek([card('Wöchentlich', 'Fr', '2026-12-04', { title: 'W' })], '2026-12-08', TODAY, S);
    expect(days.find((d) => d.date === '2026-12-11')?.items).toMatchObject([{ projected: true }]);
  });

  it('echte Termine vor vorausberechneten', () => {
    const days = buildWeek(
      [card('Täglich', 'Morgens', TODAY, { title: 'A' }), card('Monatlich', 'Woche 1', '2026-12-02', { title: 'Z' })],
      TODAY, TODAY, S,
    );
    expect(titlesPerDay(days)[1]).toEqual(['Z', 'A*']);
  });
});
