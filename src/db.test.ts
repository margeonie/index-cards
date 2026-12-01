import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDB, applyImport, cardCounts, getSettings, saveSettings } from './db';
import { parseTasksCsv } from './importTasks';

const sample = readFileSync(new URL('../sample-tasks.csv', import.meta.url), 'utf8');
let database: AppDB;
let n = 0;

function freshDb(): AppDB {
  database = new AppDB(`test-${++n}`);
  return database;
}

afterEach(async () => {
  await database?.delete();
});

describe('Einstellungen', () => {
  it('Standardwerte, wenn nichts gespeichert ist', async () => {
    expect(await getSettings(freshDb())).toEqual({ intervalDays: 2, monthlyMode: 'fixedDays' });
  });

  it('speichern und laden', async () => {
    const d = freshDb();
    await saveSettings({ intervalDays: 3, monthlyMode: 'nthMonday' }, d);
    expect(await getSettings(d)).toEqual({ intervalDays: 3, monthlyMode: 'nthMonday' });
  });
});

describe('applyImport', () => {
  it('speichert neue Karten und zählt aktive/inaktive', async () => {
    const d = freshDb();
    const result = await applyImport(parseTasksCsv(sample), '2026-12-01', d);
    expect(result).toMatchObject({ added: 5, updated: 0, unchanged: 0, problems: [] });
    expect(await cardCounts(d)).toEqual({ active: 4, inactive: 1 });
  });

  it('ist idempotent: zweiter Import behält ids, Planung und Historie', async () => {
    const d = freshDb();
    await applyImport(parseTasksCsv(sample), '2026-12-01', d);
    const card = (await d.cards.where('title').equals('Bettwäsche wechseln').first())!;
    await d.cards.update(card.id, { nextDue: '2026-12-06', postponedCount: 1 });
    await d.log.add({ id: 'log-1', cardId: card.id, date: '2026-12-05', action: 'postponed' });

    const result = await applyImport(parseTasksCsv(sample), '2026-12-06', d);
    expect(result).toMatchObject({ added: 0, updated: 0, unchanged: 5 });
    expect(await d.cards.count()).toBe(5);
    expect(await d.cards.get(card.id)).toMatchObject({ nextDue: '2026-12-06', anchor: '2026-12-05', postponedCount: 1 });
    expect(await d.log.count()).toBe(1);
  });

  it('nutzt die gespeicherten Planungs-Einstellungen für neue Karten', async () => {
    const d = freshDb();
    await saveSettings({ intervalDays: 2, monthlyMode: 'nthMonday' }, d);
    await applyImport(parseTasksCsv(sample), '2026-12-01', d);
    // Monatlich Woche 2 als 2. Montag im Dezember 2026
    expect((await d.cards.where('title').equals('Kühlschrank auswischen').first())?.nextDue).toBe('2026-12-14');
  });
});
