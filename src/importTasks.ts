/**
 * Import der Aufgabenkarten aus CSV oder JSON. Reine Funktionen, ohne Datenbank.
 *
 * Ablauf: Datei-Text → `parseTasksFile` (Zeilen + Problemzeilen) → `mergeImport`
 * (Abgleich mit vorhandenen Karten über den Titel) → Speichern in `db.ts`.
 */
import Papa from 'papaparse';
import type { Card } from './model';
import { spreadNewCards } from './spread';
import {
  initialDue,
  parseFrequency,
  validateWhen,
  type Frequency,
  type ISODate,
  type ScheduleSettings,
} from './schedule';

export interface TaskRow {
  /** Zeilennummer in der Datei (CSV: inkl. Kopfzeile) bzw. Position im JSON-Array (ab 1). */
  line: number;
  title: string;
  frequency: Frequency;
  when: string;
  minutes: number;
  area: string;
  notes: string;
  active: boolean;
}

export interface ImportProblem {
  line: number;
  title: string;
  message: string;
}

export interface ParsedImport {
  rows: TaskRow[];
  problems: ImportProblem[];
}

export const CSV_COLUMNS = ['Aufgabe', 'Häufigkeit', 'Wann', 'Minuten', 'Bereich', 'Verwenden?', 'Notizen'] as const;
type Column = (typeof CSV_COLUMNS)[number];
type RawRow = Partial<Record<Column, unknown>>;

/** Alternative Schlüssel für JSON-Dateien (englische Feldnamen wie im Datenmodell). */
const JSON_ALIASES: Record<string, Column> = {
  title: 'Aufgabe',
  frequency: 'Häufigkeit',
  when: 'Wann',
  minutes: 'Minuten',
  area: 'Bereich',
  active: 'Verwenden?',
  notes: 'Notizen',
};

/** Titel für den Abgleich: Leerraum normalisiert, Groß-/Kleinschreibung egal. */
export function normalizeTitle(title: string): string {
  return title.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de');
}

function text(value: unknown): string {
  if (value === undefined || value === null) return '';
  return String(value).normalize('NFC').trim();
}

function parseActive(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  const v = text(value).toLowerCase();
  if (['true', 'wahr', 'ja', '1', 'x'].includes(v)) return true;
  if (['false', 'falsch', 'nein', '0', ''].includes(v)) return false;
  return null;
}

function parseMinutes(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
  const v = text(value).replace(',', '.');
  if (v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

/** Prüft die Zeilen und sammelt Problemzeilen, statt sie stillschweigend zu übergehen. */
function validateRows(raw: { line: number; row: RawRow }[]): ParsedImport {
  const rows: TaskRow[] = [];
  const problems: ImportProblem[] = [];
  const seen = new Map<string, number>();

  for (const { line, row } of raw) {
    const title = text(row['Aufgabe']).replace(/\s+/g, ' ');
    const messages: string[] = [];

    if (!title) messages.push('„Aufgabe“ ist leer');

    let frequency: Frequency | null = null;
    try {
      frequency = parseFrequency(text(row['Häufigkeit']));
    } catch (e) {
      messages.push((e as Error).message);
    }

    const when = text(row['Wann']);
    if (frequency) {
      const problem = validateWhen(frequency, when);
      if (problem) messages.push(problem);
    }

    const minutes = parseMinutes(row['Minuten']);
    if (minutes === null) messages.push(`„Minuten“ ist keine Zahl: „${text(row['Minuten'])}“`);

    const active = parseActive(row['Verwenden?']);
    if (active === null) messages.push(`„Verwenden?“ muss TRUE oder FALSE sein, nicht „${text(row['Verwenden?'])}“`);

    if (title) {
      const key = normalizeTitle(title);
      const first = seen.get(key);
      if (first !== undefined) messages.push(`Doppelter Titel (schon in Zeile ${first})`);
      else seen.set(key, line);
    }

    if (messages.length > 0 || !frequency || minutes === null || active === null) {
      for (const message of messages) problems.push({ line, title, message });
      continue;
    }

    rows.push({ line, title, frequency, when, minutes, area: text(row['Bereich']), notes: text(row['Notizen']), active });
  }

  return { rows, problems };
}

export function parseTasksCsv(content: string): ParsedImport {
  const result = Papa.parse<Record<string, string>>(content.replace(/^﻿/, ''), {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim(),
  });

  const fields = result.meta.fields ?? [];
  const missing = CSV_COLUMNS.filter((c) => c !== 'Notizen' && !fields.includes(c));
  if (missing.length > 0) {
    return {
      rows: [],
      problems: [
        {
          line: 1,
          title: '',
          message: `Spalten fehlen: ${missing.join(', ')}. Erwartet: ${CSV_COLUMNS.join(', ')}`,
        },
      ],
    };
  }

  const problems: ImportProblem[] = result.errors
    .filter((e) => e.row !== undefined)
    .map((e) => ({ line: (e.row ?? 0) + 2, title: '', message: `CSV-Fehler: ${e.message}` }));

  // Zeilennummer = Datensatz + 2 (Kopfzeile). Stimmt nicht exakt, wenn Notizen Zeilenumbrüche
  // enthalten; deshalb steht in jeder Problemmeldung zusätzlich der Titel.
  const parsed = validateRows(result.data.map((row, i) => ({ line: i + 2, row: row as RawRow })));
  return { rows: parsed.rows, problems: [...problems, ...parsed.problems] };
}

export function parseTasksJson(content: string): ParsedImport {
  let data: unknown;
  try {
    data = JSON.parse(content.replace(/^﻿/, ''));
  } catch (e) {
    return { rows: [], problems: [{ line: 0, title: '', message: `Kein gültiges JSON: ${(e as Error).message}` }] };
  }
  // Erlaubt: Array von Aufgaben oder { tasks: [...] } / { cards: [...] }
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object'
      ? ((data as Record<string, unknown>).tasks ?? (data as Record<string, unknown>).cards)
      : undefined;
  if (!Array.isArray(list)) {
    return { rows: [], problems: [{ line: 0, title: '', message: 'JSON muss eine Liste von Aufgaben enthalten' }] };
  }

  return validateRows(
    list.map((item, i) => {
      const row: RawRow = {};
      if (item && typeof item === 'object') {
        for (const [key, value] of Object.entries(item as Record<string, unknown>)) {
          const column = (CSV_COLUMNS as readonly string[]).includes(key) ? (key as Column) : JSON_ALIASES[key];
          if (column) row[column] = value;
        }
      }
      return { line: i + 1, row };
    }),
  );
}

/** Erkennt das Format anhand der Dateiendung, sonst am Inhalt. */
export function parseTasksFile(fileName: string, content: string): ParsedImport {
  const name = fileName.toLowerCase();
  if (name.endsWith('.json')) return parseTasksJson(content);
  if (name.endsWith('.csv')) return parseTasksCsv(content);
  return /^\s*[[{]/.test(content.replace(/^﻿/, '')) ? parseTasksJson(content) : parseTasksCsv(content);
}

export interface MergeResult {
  /** Karten, die gespeichert werden müssen (neu oder geändert). */
  put: Card[];
  added: number;
  updated: number;
  unchanged: number;
  /** Karten in der Datenbank, die in der Datei nicht vorkommen (werden nicht gelöscht). */
  notInFile: number;
}

/**
 * Gleicht importierte Zeilen mit vorhandenen Karten ab (über den Titel).
 * Neue Karten bekommen ihr erstes Fach und werden, falls sie alle heute fällig wären,
 * auf die nächsten Tage verteilt (siehe spread.ts). Bestehende Karten behalten nextDue,
 * anchor, postponedCount, lastDone, Historie und ihren Aktiv-Schalter aus der App.
 * Nur die übrigen Stammdaten werden überschrieben.
 */
export function mergeImport(
  existing: readonly Card[],
  rows: readonly TaskRow[],
  today: ISODate,
  settings: ScheduleSettings,
  newId: () => string,
): MergeResult {
  const byTitle = new Map(existing.map((c) => [normalizeTitle(c.title), c]));
  const result: MergeResult = { put: [], added: 0, updated: 0, unchanged: 0, notInFile: 0 };
  const matched = new Set<string>();
  const added: Card[] = [];

  for (const row of rows) {
    // „Verwenden?“ gilt nur für neue Karten; danach hat der Schalter in der App Vorrang.
    const master = {
      title: row.title,
      frequency: row.frequency,
      when: row.when,
      minutes: row.minutes,
      area: row.area,
      notes: row.notes,
    };
    const current = byTitle.get(normalizeTitle(row.title));

    if (!current) {
      const due = initialDue(row, today, settings);
      added.push({ id: newId(), ...master, active: row.active, nextDue: due, anchor: due, postponedCount: 0 });
      continue;
    }

    matched.add(current.id);
    const changed = (Object.keys(master) as (keyof typeof master)[]).some((k) => current[k] !== master[k]);
    if (changed) {
      result.put.push({ ...current, ...master });
      result.updated++;
    } else {
      result.unchanged++;
    }
  }

  result.put.push(...spreadNewCards(added, existing, today, settings));
  result.added = added.length;
  result.notInFile = existing.filter((c) => !matched.has(c.id)).length;
  return result;
}
