import { describe, expect, it } from 'vitest';
import type { Card } from './model';
import type { Frequency } from './schedule';
import { buildToday, overdueText, summaryText } from './today';

const TODAY = '2026-12-01';
let n = 0;
function card(frequency: Frequency, when: string, extra: Partial<Card> = {}): Card {
  n++;
  return {
    id: `c${n}`, title: `Karte ${n}`, frequency, when, minutes: 10, area: '', notes: '', active: true,
    nextDue: TODAY, anchor: TODAY, postponedCount: 0, ...extra,
  };
}

describe('buildToday', () => {
  it('gruppiert nach Morgens → Jederzeit → Abends; feste Termine zählen als Jederzeit', () => {
    const m = card('Täglich', 'Morgens');
    const a = card('Alle 2–3 Tage', 'Abends');
    const j = card('Täglich', 'Jederzeit');
    const w = card('Wöchentlich', 'Di');
    const view = buildToday([m, a, j, w], TODAY);
    expect(view.groups.Morgens.map((i) => i.card)).toEqual([m]);
    expect(view.groups.Jederzeit.map((i) => i.card)).toEqual([j, w]);
    expect(view.groups.Abends.map((i) => i.card)).toEqual([a]);
  });

  it('überfällige Karten oben, am längsten überfällige zuerst', () => {
    const one = card('Täglich', 'Morgens', { nextDue: '2026-11-30' });
    const three = card('Wöchentlich', 'Sa', { nextDue: '2026-11-28' });
    const view = buildToday([one, three], TODAY);
    expect(view.overdue.map((i) => [i.card, i.overdueDays])).toEqual([[three, 3], [one, 1]]);
    expect(view.groups.Morgens).toEqual([]);
  });

  it('lässt inaktive und zukünftige Karten weg', () => {
    const view = buildToday([card('Täglich', 'Morgens', { active: false }), card('Täglich', 'Morgens', { nextDue: '2026-12-02' })], TODAY);
    expect(view.count).toBe(0);
  });

  it('„Morgens & abends“: erst Morgens, nach dem Morgen-Teil Abends', () => {
    const c = card('Täglich', 'Morgens & abends');
    expect(buildToday([c], TODAY).groups.Morgens).toMatchObject([{ part: 'morning' }]);
    const after = { ...c, morningDone: TODAY };
    expect(buildToday([after], TODAY).groups.Abends).toMatchObject([{ part: 'evening' }]);
    // morningDone von gestern zählt nicht
    expect(buildToday([{ ...c, morningDone: '2026-11-30' }], TODAY).groups.Morgens).toHaveLength(1);
  });

  it('sortiert innerhalb der Gruppe nach Häufigkeit, dann Titel', () => {
    const monthly = card('Monatlich', 'Woche 1', { title: 'A' });
    const weekly = card('Wöchentlich', 'Di', { title: 'B' });
    const daily = card('Täglich', 'Jederzeit', { title: 'C' });
    expect(buildToday([monthly, weekly, daily], TODAY).groups.Jederzeit.map((i) => i.card.title)).toEqual(['C', 'B', 'A']);
  });

  it('zählt Karten und Minuten inkl. überfälliger', () => {
    const view = buildToday([card('Täglich', 'Morgens', { minutes: 5 }), card('Wöchentlich', 'Mo', { nextDue: '2026-11-30', minutes: 60 })], TODAY);
    expect(summaryText(view)).toBe('2 Karten · ca. 65 Min');
  });
});

describe('Texte', () => {
  it('Kopfzeile', () => {
    expect(summaryText({ count: 1, minutes: 5 })).toBe('1 Karte · ca. 5 Min');
    expect(summaryText({ count: 0, minutes: 0 })).toBe('Keine Karten mehr für heute');
  });
  it('überfällig', () => {
    expect(overdueText(1)).toBe('überfällig seit 1 Tag');
    expect(overdueText(4)).toBe('überfällig seit 4 Tagen');
  });
});
