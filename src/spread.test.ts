import { describe, expect, it } from 'vitest';
import type { Card } from './model';
import type { Frequency, ScheduleSettings } from './schedule';
import { spreadNewCards } from './spread';

const SETTINGS: ScheduleSettings = { intervalDays: 2, monthlyMode: 'fixedDays' };
const TODAY = '2026-12-01'; // Di; Monatlich Woche 1 (Tag 1) ist heute fällig

let n = 0;
function card(frequency: Frequency, when: string, minutes: number, nextDue = TODAY, active = true): Card {
  n++;
  return {
    id: `c${n}`, title: `Karte ${n}`, frequency, when, minutes, area: '', notes: '', active,
    nextDue, anchor: nextDue, postponedCount: 0,
  };
}

function dueDays(cards: Card[]): string[] {
  return cards.map((c) => c.nextDue);
}

describe('spreadNewCards', () => {
  it('Täglich bleibt immer heute', () => {
    const cards = [card('Täglich', 'Morgens', 10), card('Täglich', 'Abends', 10), card('Täglich', 'Jederzeit', 10)];
    expect(dueDays(spreadNewCards(cards, [], TODAY, SETTINGS))).toEqual([TODAY, TODAY, TODAY]);
  });

  it('Alle 2–3 Tage höchstens bis zum Tag vor dem nächsten Fach', () => {
    const cards = [card('Alle 2–3 Tage', 'Morgens', 10), card('Alle 2–3 Tage', 'Morgens', 10), card('Alle 2–3 Tage', 'Morgens', 10)];
    const result = dueDays(spreadNewCards(cards, [], TODAY, SETTINGS));
    expect(result.every((d) => d === TODAY || d === '2026-12-02')).toBe(true);
    expect(result.filter((d) => d === TODAY)).toHaveLength(2); // 2 + 1, bei Gleichstand der frühere Tag

    const three = dueDays(spreadNewCards(cards, [], TODAY, { ...SETTINGS, intervalDays: 3 }));
    expect([...three].sort()).toEqual([TODAY, '2026-12-02', '2026-12-03']);
  });

  it('Monatliche Karten werden über die Woche verteilt, nach Minuten ausgeglichen', () => {
    const cards = [
      card('Monatlich', 'Woche 1', 60),
      card('Monatlich', 'Woche 1', 30),
      card('Monatlich', 'Woche 1', 30),
      card('Monatlich', 'Woche 1', 10),
    ];
    const result = spreadNewCards(cards, [], TODAY, SETTINGS);
    // Längste zuerst: 60 → heute, 30 → morgen, 30 → übermorgen, 10 → Tag 3
    expect(dueDays(result)).toEqual([TODAY, '2026-12-02', '2026-12-03', '2026-12-04']);
  });

  it('nie weiter als 7 Tage', () => {
    const cards = Array.from({ length: 20 }, () => card('Vierteljährlich', 'Mär / Jun / Sep / Dez', 15));
    const result = dueDays(spreadNewCards(cards, [], TODAY, SETTINGS));
    expect(result.every((d) => d >= TODAY && d <= '2026-12-07')).toBe(true);
  });

  it('Wöchentlich am heutigen Wochentag höchstens 6 Tage', () => {
    const heavy = [0, 1, 2, 3, 4, 5].map((i) => card('Jährlich', 'Januar', 100, `2026-12-0${i + 2}`));
    const [weekly] = spreadNewCards([card('Wöchentlich', 'Di', 10)], heavy, TODAY, SETTINGS);
    // Tage 1–6 sind belegt, Tag 7 wäre schon das nächste reguläre Fach → bleibt heute
    expect(weekly.nextDue).toBe(TODAY);
  });

  it('berücksichtigt die Last vorhandener Karten', () => {
    const existing = [
      card('Täglich', 'Morgens', 30),
      card('Wöchentlich', 'Di', 45, TODAY),
      card('Wöchentlich', 'Mi', 45, '2026-12-02'),
    ];
    const [monthly] = spreadNewCards([card('Monatlich', 'Woche 1', 20)], existing, TODAY, SETTINGS);
    expect(monthly.nextDue).toBe('2026-12-03');
  });

  it('Täglich zählt an jedem Tag, schiebt also nicht alles von heute weg', () => {
    const existing = [card('Täglich', 'Morgens', 30)];
    const [monthly] = spreadNewCards([card('Monatlich', 'Woche 1', 20)], existing, TODAY, SETTINGS);
    expect(monthly.nextDue).toBe(TODAY);
  });

  it('Alle 2–3 Tage zählt an jedem Fälligkeitstag im Zeitraum', () => {
    // Pflanzen an Tag 0, 2, 4, 6 → Monatskarte landet an Tag 1
    const existing = [card('Alle 2–3 Tage', 'Morgens', 30)];
    const [monthly] = spreadNewCards([card('Monatlich', 'Woche 1', 20)], existing, TODAY, SETTINGS);
    expect(monthly.nextDue).toBe('2026-12-02');
  });

  it('der Anker bleibt beim regulären Fach, postponedCount bleibt 0', () => {
    const [, moved] = spreadNewCards([card('Monatlich', 'Woche 1', 30), card('Monatlich', 'Woche 1', 30)], [], TODAY, SETTINGS);
    expect(moved).toMatchObject({ nextDue: '2026-12-02', anchor: TODAY, postponedCount: 0 });
  });

  it('inaktive Karten und Karten, die nicht heute fällig sind, bleiben unverändert', () => {
    const inactive = card('Monatlich', 'Woche 1', 30, TODAY, false);
    const later = card('Monatlich', 'Woche 2', 30, '2026-12-08');
    const busy = card('Täglich', 'Morgens', 60);
    expect(spreadNewCards([busy, inactive, later], [], TODAY, SETTINGS)).toEqual([busy, inactive, later]);
  });
});
