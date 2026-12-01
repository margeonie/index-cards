/**
 * Lokale Datenbank (IndexedDB über Dexie). Alle Daten bleiben auf dem Gerät.
 */
import Dexie, { type Table } from 'dexie';
import { mergeImport, type MergeResult, type ParsedImport } from './importTasks';
import type { Card, LogEntry } from './model';
import { createBackup, type Backup } from './backup';
import { DEFAULT_SETTINGS, todayISO, type ISODate, type ScheduleSettings } from './schedule';

interface MetaEntry {
  key: string;
  value: unknown;
}

export class AppDB extends Dexie {
  cards!: Table<Card, string>;
  log!: Table<LogEntry, string>;
  meta!: Table<MetaEntry, string>;

  constructor(name = 'index-cards') {
    super(name);
    this.version(1).stores({
      cards: 'id, title, nextDue, active, area, frequency',
      log: 'id, cardId, date',
      meta: 'key',
    });
  }
}

export const db = new AppDB();

export function newId(): string {
  return crypto.randomUUID();
}

// ---------------------------------------------------------------------------
// Einstellungen und Metadaten

export async function getSettings(database: AppDB = db): Promise<ScheduleSettings> {
  const entry = await database.meta.get('settings');
  return { ...DEFAULT_SETTINGS, ...(entry?.value as Partial<ScheduleSettings> | undefined) };
}

export async function saveSettings(settings: ScheduleSettings, database: AppDB = db): Promise<void> {
  await database.meta.put({ key: 'settings', value: settings });
}

export async function getLastBackup(database: AppDB = db): Promise<ISODate | null> {
  const entry = await database.meta.get('lastBackup');
  return (entry?.value as ISODate | undefined) ?? null;
}

// ---------------------------------------------------------------------------
// Import

export interface ImportResult extends Omit<MergeResult, 'put'> {
  problems: ParsedImport['problems'];
}

/**
 * Übernimmt geprüfte Zeilen in die Datenbank (idempotent, Abgleich über den Titel).
 * Läuft in einer Transaktion: entweder alles oder nichts.
 */
export async function applyImport(parsed: ParsedImport, today: ISODate, database: AppDB = db): Promise<ImportResult> {
  return database.transaction('rw', database.cards, database.meta, async () => {
    const settings = await getSettings(database);
    const existing = await database.cards.toArray();
    const { put, ...counts } = mergeImport(existing, parsed.rows, today, settings, newId);
    await database.cards.bulkPut(put);
    return { ...counts, problems: parsed.problems };
  });
}

export async function cardCounts(database: AppDB = db): Promise<{ active: number; inactive: number }> {
  const all = await database.cards.toArray();
  const active = all.filter((c) => c.active).length;
  return { active, inactive: all.length - active };
}

// ---------------------------------------------------------------------------
// Backup

export async function setLastBackup(date: ISODate, database: AppDB = db): Promise<void> {
  await database.meta.put({ key: 'lastBackup', value: date });
}

export async function exportBackup(now: Date, database: AppDB = db): Promise<Backup> {
  return database.transaction('r', database.cards, database.log, database.meta, async () =>
    createBackup(await database.cards.toArray(), await database.log.toArray(), await getSettings(database), now),
  );
}

/**
 * Ersetzt alle Karten, die Historie und die Einstellungen durch das Backup.
 * Läuft in einer Transaktion: Schlägt etwas fehl, bleiben die alten Daten unverändert.
 */
export async function restoreBackup(backup: Backup, database: AppDB = db): Promise<void> {
  await database.transaction('rw', database.cards, database.log, database.meta, async () => {
    await database.cards.clear();
    await database.log.clear();
    await database.cards.bulkAdd(backup.cards);
    await database.log.bulkAdd(backup.log);
    await saveSettings(backup.settings, database);
    // Die Daten sind so sicher wie das Backup, aus dem sie stammen.
    await setLastBackup(todayISO(new Date(backup.exportedAt)), database);
  });
}
