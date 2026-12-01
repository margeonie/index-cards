/**
 * Backup-Format: eine JSON-Datei mit Karten, Historie und Einstellungen.
 * Reine Funktionen (Erstellen, Prüfen, Erinnerung); Speichern/Laden in db.ts.
 */
import type { Card, LogEntry } from './model';
import {
  DEFAULT_SETTINGS,
  diffDays,
  parseFrequency,
  validateWhen,
  type ISODate,
  type ScheduleSettings,
} from './schedule';

export const BACKUP_FORMAT = 'index-cards-backup';
export const BACKUP_VERSION = 1;
export const BACKUP_REMINDER_DAYS = 14;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  /** Zeitpunkt des Exports (ISO-Zeitstempel). */
  exportedAt: string;
  settings: ScheduleSettings;
  cards: Card[];
  log: LogEntry[];
}

export function createBackup(cards: Card[], log: LogEntry[], settings: ScheduleSettings, now: Date): Backup {
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now.toISOString(), settings, cards, log };
}

export function backupFileName(today: ISODate): string {
  return `karteikarten-backup-${today}.json`;
}

// ---------------------------------------------------------------------------
// Prüfen

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ACTIONS: LogEntry['action'][] = ['done', 'postponed', 'skipped'];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isDate = (v: unknown): v is ISODate => typeof v === 'string' && ISO_DATE.test(v);
const isOptDate = (v: unknown) => v === undefined || isDate(v);

function cardProblem(c: unknown): string | null {
  if (!isObj(c)) return 'ist kein Objekt';
  if (typeof c.id !== 'string' || !c.id) return 'hat keine id';
  if (typeof c.title !== 'string' || !c.title.trim()) return 'hat keinen Titel';
  if (typeof c.frequency !== 'string') return 'hat keine Häufigkeit';
  try {
    if (parseFrequency(c.frequency) !== c.frequency) return `hat eine ungültige Häufigkeit „${c.frequency}“`;
  } catch {
    return `hat eine ungültige Häufigkeit „${c.frequency}“`;
  }
  if (typeof c.when !== 'string') return 'hat kein „Wann“';
  const whenProblem = validateWhen(c.frequency as Card['frequency'], c.when);
  if (whenProblem) return whenProblem;
  if (typeof c.minutes !== 'number' || !(c.minutes >= 0)) return 'hat ungültige Minuten';
  if (typeof c.area !== 'string' || typeof c.notes !== 'string') return 'hat ungültigen Bereich oder Notizen';
  if (typeof c.active !== 'boolean') return 'hat keinen Aktiv-Status';
  if (!isDate(c.nextDue) || !isDate(c.anchor)) return 'hat ungültige Fälligkeit (nextDue/anchor)';
  if (!Number.isInteger(c.postponedCount) || (c.postponedCount as number) < 0) return 'hat ungültigen Verschiebe-Zähler';
  if (!isOptDate(c.lastDone) || !isOptDate(c.morningDone)) return 'hat ungültiges Datum (lastDone/morningDone)';
  return null;
}

function logProblem(e: unknown, cardIds: Set<string>): string | null {
  if (!isObj(e)) return 'ist kein Objekt';
  if (typeof e.id !== 'string' || !e.id) return 'hat keine id';
  if (typeof e.cardId !== 'string' || !cardIds.has(e.cardId)) return 'gehört zu keiner Karte im Backup';
  if (!isDate(e.date)) return 'hat ein ungültiges Datum';
  if (!ACTIONS.includes(e.action as LogEntry['action'])) return `hat eine unbekannte Aktion „${String(e.action)}“`;
  return null;
}

function parseSettings(s: unknown): ScheduleSettings | null {
  if (s === undefined) return DEFAULT_SETTINGS;
  if (!isObj(s)) return null;
  const merged = { ...DEFAULT_SETTINGS, ...s };
  if (merged.intervalDays !== 2 && merged.intervalDays !== 3) return null;
  if (merged.monthlyMode !== 'fixedDays' && merged.monthlyMode !== 'nthMonday') return null;
  return { intervalDays: merged.intervalDays, monthlyMode: merged.monthlyMode };
}

/** Schnelltest, ob ein Text ein Backup dieser App ist (statt einer Aufgabenliste). */
export function isBackupJson(text: string): boolean {
  try {
    const data: unknown = JSON.parse(text.replace(/^﻿/, ''));
    return isObj(data) && data.format === BACKUP_FORMAT;
  } catch {
    return false;
  }
}

export type ParseBackupResult = { backup: Backup } | { error: string };

/** Prüft ein Backup vollständig. Bei einem Fehler wird nichts übernommen. */
export function parseBackup(text: string): ParseBackupResult {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    return { error: 'Die Datei ist kein gültiges JSON.' };
  }
  if (!isObj(data) || data.format !== BACKUP_FORMAT) {
    return { error: 'Die Datei ist kein Backup dieser App.' };
  }
  if (typeof data.version !== 'number' || data.version > BACKUP_VERSION) {
    return { error: 'Das Backup stammt aus einer neueren Version der App. Bitte die App aktualisieren.' };
  }
  if (typeof data.exportedAt !== 'string' || Number.isNaN(Date.parse(data.exportedAt))) {
    return { error: 'Im Backup fehlt das Export-Datum.' };
  }
  if (!Array.isArray(data.cards) || !Array.isArray(data.log)) {
    return { error: 'Im Backup fehlen Karten oder Historie.' };
  }

  const ids = new Set<string>();
  for (const [i, c] of data.cards.entries()) {
    const problem = cardProblem(c);
    const label = isObj(c) && typeof c.title === 'string' ? `„${c.title}“` : `Nr. ${i + 1}`;
    if (problem) return { error: `Karte ${label} ${problem}.` };
    const id = (c as Card).id;
    if (ids.has(id)) return { error: `Karte ${label} kommt doppelt vor.` };
    ids.add(id);
  }
  for (const [i, e] of data.log.entries()) {
    const problem = logProblem(e, ids);
    if (problem) return { error: `Historien-Eintrag Nr. ${i + 1} ${problem}.` };
  }
  const settings = parseSettings(data.settings);
  if (!settings) return { error: 'Die Einstellungen im Backup sind ungültig.' };

  return {
    backup: {
      format: BACKUP_FORMAT,
      version: data.version,
      exportedAt: data.exportedAt,
      settings,
      cards: data.cards as Card[],
      log: data.log as LogEntry[],
    },
  };
}

// ---------------------------------------------------------------------------
// Erinnerung

/** Erinnern, wenn es Karten gibt und das letzte Backup fehlt oder älter als 14 Tage ist. */
export function needsBackupReminder(lastBackup: ISODate | null, today: ISODate, cardCount: number): boolean {
  if (cardCount === 0) return false;
  return lastBackup === null || diffDays(lastBackup, today) > BACKUP_REMINDER_DAYS;
}

export function backupAgeText(lastBackup: ISODate | null, today: ISODate): string {
  if (lastBackup === null) return 'Noch kein Backup';
  const days = diffDays(lastBackup, today);
  if (days <= 0) return 'Letztes Backup: heute';
  if (days === 1) return 'Letztes Backup: gestern';
  return `Letztes Backup: vor ${days} Tagen`;
}
