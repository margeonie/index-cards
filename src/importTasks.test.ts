import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mergeImport, normalizeTitle, parseTasksCsv, parseTasksFile, parseTasksJson, type TaskRow } from './importTasks';
import type { Card } from './model';
import type { ScheduleSettings } from './schedule';

const SETTINGS: ScheduleSettings = { intervalDays: 2, monthlyMode: 'fixedDays' };
const TODAY = '2026-12-01'; // Di
const HEADER = 'Aufgabe,Häufigkeit,Wann,Minuten,Bereich,Verwenden?,Notizen';
const sample = readFileSync(new URL('../sample-tasks.csv', import.meta.url), 'utf8');

function ids() {
  let n = 0;
  return () => `id-${++n}`;
}

describe('parseTasksCsv', () => {
  it('liest sample-tasks.csv ohne Probleme', () => {
    const { rows, problems } = parseTasksCsv(sample);
    expect(problems).toEqual([]);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual({
      line: 2,
      title: 'Pflanzen gießen',
      frequency: 'Alle 2–3 Tage',
      when: 'Morgens',
      minutes: 5,
      area: 'Wohnzimmer',
      notes: 'Kakteen nur einmal pro Woche',
      active: true,
    });
  });

  it('Notizen mit Komma in Anführungszeichen bleiben ganz', () => {
    const { rows } = parseTasksCsv(sample);
    expect(rows.find((r) => r.title === 'Bettwäsche wechseln')?.notes).toBe('Bei 60 °C waschen, Bezüge auf links');
  });

  it('Verwenden? = FALSE wird als inaktive Karte übernommen, nicht verworfen', () => {
    const { rows } = parseTasksCsv(sample);
    expect(rows.find((r) => r.title === 'Fenster putzen')?.active).toBe(false);
  });

  it('versteht BOM und Semikolon als Trennzeichen (deutsches Excel)', () => {
    const csv = '﻿' + HEADER.replaceAll(',', ';') + '\r\nMüll rausbringen;Wöchentlich;Mo;5;Müll;WAHR;\r\n';
    const { rows, problems } = parseTasksCsv(csv);
    expect(problems).toEqual([]);
    expect(rows).toMatchObject([{ title: 'Müll rausbringen', frequency: 'Wöchentlich', when: 'Mo', active: true }]);
  });

  it('akzeptiert Bindestrich statt Gedankenstrich in „Alle 2-3 Tage“', () => {
    const { rows } = parseTasksCsv(`${HEADER}\nLüften,Alle 2-3 Tage,Morgens,5,Wohnung,TRUE,\n`);
    expect(rows[0].frequency).toBe('Alle 2–3 Tage');
  });

  it('listet Problemzeilen mit Zeilennummer und Titel, gültige Zeilen kommen trotzdem durch', () => {
    const csv = [
      HEADER,
      'Gültig,Täglich,Morgens,5,Küche,TRUE,',
      'Falsche Häufigkeit,Zweiwöchentlich,Mo,5,Küche,TRUE,',
      'Falsches Wann,Wöchentlich,Morgens,5,Küche,TRUE,',
      'Falsche Minuten,Täglich,Abends,viel,Küche,TRUE,',
      'Falsches Verwenden,Täglich,Abends,5,Küche,vielleicht,',
      ',Täglich,Abends,5,Küche,TRUE,',
      'gültig ,Täglich,Abends,5,Küche,TRUE,',
    ].join('\n');
    const { rows, problems } = parseTasksCsv(csv);
    expect(rows.map((r) => r.title)).toEqual(['Gültig']);
    expect(problems.map((p) => [p.line, p.title])).toEqual([
      [3, 'Falsche Häufigkeit'],
      [4, 'Falsches Wann'],
      [5, 'Falsche Minuten'],
      [6, 'Falsches Verwenden'],
      [7, ''],
      [8, 'gültig'],
    ]);
    expect(problems[0].message).toMatch(/Zweiwöchentlich/);
    expect(problems[1].message).toMatch(/Morgens/);
    expect(problems[5].message).toMatch(/Doppelter Titel.*Zeile 2/);
  });

  it('fehlende Spalten ergeben genau ein Problem und keine Zeilen', () => {
    const { rows, problems } = parseTasksCsv('Aufgabe,Häufigkeit\nX,Täglich\n');
    expect(rows).toEqual([]);
    expect(problems).toHaveLength(1);
    expect(problems[0].message).toMatch(/Wann/);
  });

  it('leere Minuten zählen als 0, leere Notizen-Spalte darf fehlen', () => {
    const csv = 'Aufgabe,Häufigkeit,Wann,Minuten,Bereich,Verwenden?\nX,Täglich,Jederzeit,,Küche,TRUE\n';
    const { rows, problems } = parseTasksCsv(csv);
    expect(problems).toEqual([]);
    expect(rows[0]).toMatchObject({ minutes: 0, notes: '' });
  });
});

describe('parseTasksJson', () => {
  it('Liste mit deutschen Spaltennamen', () => {
    const json = JSON.stringify([
      { Aufgabe: 'Müll', Häufigkeit: 'Wöchentlich', Wann: 'Mo', Minuten: 5, Bereich: 'Müll', 'Verwenden?': true },
    ]);
    expect(parseTasksJson(json).rows).toMatchObject([{ title: 'Müll', minutes: 5, active: true }]);
  });

  it('{ tasks: [...] } mit englischen Feldnamen', () => {
    const json = JSON.stringify({
      tasks: [{ title: 'Müll', frequency: 'Wöchentlich', when: 'Mo', minutes: 5, area: 'Müll', active: false }],
    });
    expect(parseTasksJson(json).rows).toMatchObject([{ title: 'Müll', active: false }]);
  });

  it('ungültiges JSON wird als Problem gemeldet', () => {
    const { rows, problems } = parseTasksJson('{kaputt');
    expect(rows).toEqual([]);
    expect(problems[0].message).toMatch(/JSON/);
  });

  it('Problemzeilen mit Position im Array', () => {
    const json = JSON.stringify([
      { title: 'A', frequency: 'Täglich', when: 'Morgens', active: true },
      { title: 'B', frequency: 'Täglich', when: 'Mo', active: true },
    ]);
    expect(parseTasksJson(json).problems).toMatchObject([{ line: 2, title: 'B' }]);
  });
});

describe('parseTasksFile', () => {
  it('erkennt das Format an Endung oder Inhalt', () => {
    const json = '[{"title":"A","frequency":"Täglich","when":"Morgens","active":true}]';
    expect(parseTasksFile('aufgaben.json', json).rows).toHaveLength(1);
    expect(parseTasksFile('aufgaben.csv', sample).rows).toHaveLength(5);
    expect(parseTasksFile('aufgaben', json).rows).toHaveLength(1);
    expect(parseTasksFile('aufgaben.txt', sample).rows).toHaveLength(5);
  });
});

describe('normalizeTitle', () => {
  it('ignoriert Groß-/Kleinschreibung und Leerraum', () => {
    expect(normalizeTitle('  Bad   putzen ')).toBe(normalizeTitle('bad putzen'));
  });
});

describe('mergeImport', () => {
  const rows = (): TaskRow[] => parseTasksCsv(sample).rows;

  it('neue Karten bekommen ihr erstes Fach; was heute fällig wäre, wird ggf. verteilt', () => {
    const { put, added } = mergeImport([], rows(), TODAY, SETTINGS, ids());
    expect(added).toBe(5);
    // Täglich bleibt heute. Alle 2–3 Tage bleibt auch heute: Die Spülmaschine ist jeden Tag dran,
    // heute und morgen sind also gleich belegt, und bei Gleichstand gewinnt der frühere Tag.
    expect(put.find((c) => c.title === 'Spülmaschine ausräumen')).toMatchObject({ nextDue: TODAY, anchor: TODAY });
    expect(put.find((c) => c.title === 'Pflanzen gießen')).toMatchObject({ nextDue: TODAY, anchor: TODAY, postponedCount: 0 });
    // Alle 2 Wochen Sa → Sa 05.12.; Monatlich Woche 2 → 08.12.; Halbjährlich Apr/Okt → 01.04.2027
    expect(put.find((c) => c.title === 'Bettwäsche wechseln')?.nextDue).toBe('2026-12-05');
    expect(put.find((c) => c.title === 'Kühlschrank auswischen')?.nextDue).toBe('2026-12-08');
    expect(put.find((c) => c.title === 'Fenster putzen')).toMatchObject({ nextDue: '2027-04-01', active: false });
    expect(new Set(put.map((c) => c.id)).size).toBe(5);
  });

  it('erneuter Import derselben Datei ändert nichts', () => {
    const first = mergeImport([], rows(), TODAY, SETTINGS, ids()).put;
    const second = mergeImport(first, rows(), '2026-12-10', SETTINGS, ids());
    expect(second).toMatchObject({ put: [], added: 0, updated: 0, unchanged: 5, notInFile: 0 });
  });

  it('geänderte Stammdaten werden übernommen, Planung und id bleiben', () => {
    const [card] = mergeImport([], rows().slice(0, 1), TODAY, SETTINGS, ids()).put;
    const planned: Card = { ...card, nextDue: '2026-12-07', anchor: '2026-12-05', postponedCount: 2, lastDone: '2026-12-03' };
    const changed = { ...rows()[0], minutes: 8, notes: 'Neu', area: 'Balkon', when: 'Abends' };

    const result = mergeImport([planned], [changed], '2026-12-07', SETTINGS, ids());
    expect(result).toMatchObject({ added: 0, updated: 1, unchanged: 0 });
    expect(result.put[0]).toEqual({ ...planned, minutes: 8, notes: 'Neu', area: 'Balkon', when: 'Abends' });
  });

  it('Abgleich ignoriert Groß-/Kleinschreibung und Leerraum im Titel', () => {
    const existing = mergeImport([], rows().slice(0, 1), TODAY, SETTINGS, ids()).put;
    const renamed = { ...rows()[0], title: 'pflanzen  GIESSEN' };
    // „ß“ vs. „SS“ ist ein anderer Titel – das soll eine neue Karte geben
    expect(mergeImport(existing, [renamed], TODAY, SETTINGS, ids()).added).toBe(1);
    const spaced = { ...rows()[0], title: ' pflanzen  gießen ' };
    expect(mergeImport(existing, [spaced], TODAY, SETTINGS, ids())).toMatchObject({ added: 0, updated: 1 });
  });

  it('Verwenden? gilt nur für neue Karten: der Schalter in der App hat Vorrang', () => {
    const existing = mergeImport([], rows(), TODAY, SETTINGS, ids()).put;
    // In der App umgeschaltet: Fenster putzen aktiv, Pflanzen gießen inaktiv
    const toggled = existing.map((c) =>
      c.title === 'Fenster putzen' ? { ...c, active: true } : c.title === 'Pflanzen gießen' ? { ...c, active: false } : c,
    );
    const result = mergeImport(toggled, rows(), TODAY, SETTINGS, ids());
    expect(result).toMatchObject({ put: [], unchanged: 5 });

    // Auch wenn sich andere Stammdaten ändern, bleibt der Schalter aus der App
    const changed = rows().map((r) => (r.title === 'Fenster putzen' ? { ...r, minutes: 90 } : r));
    expect(mergeImport(toggled, changed, TODAY, SETTINGS, ids()).put).toMatchObject([
      { title: 'Fenster putzen', minutes: 90, active: true },
    ]);
  });

  it('Karten, die in der Datei fehlen, werden gezählt, aber nicht gelöscht', () => {
    const existing = mergeImport([], rows(), TODAY, SETTINGS, ids()).put;
    const result = mergeImport(existing, rows().slice(0, 3), TODAY, SETTINGS, ids());
    expect(result).toMatchObject({ put: [], unchanged: 3, notInFile: 2 });
  });
});
