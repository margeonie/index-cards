/**
 * Planungslogik der Karteikarten. Reine Funktionen, keine Seiteneffekte.
 *
 * Datumswerte sind immer lokale Kalendertage im Format `YYYY-MM-DD`. Intern wird
 * mit `Date.UTC` gerechnet; dadurch gibt es keine Verschiebungen durch Zeitzonen
 * oder Sommerzeit.
 */

export type ISODate = string;

export const FREQUENCIES = [
  'Täglich',
  'Alle 2–3 Tage',
  'Wöchentlich',
  'Alle 2 Wochen',
  'Monatlich',
  'Vierteljährlich',
  'Halbjährlich',
  'Jährlich',
] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const TIMES_OF_DAY = ['Morgens', 'Abends', 'Jederzeit', 'Morgens & abends'] as const;
export type TimeOfDay = (typeof TIMES_OF_DAY)[number];

export interface ScheduleSettings {
  /** Abstand für „Alle 2–3 Tage“. */
  intervalDays: 2 | 3;
  /** „Woche N“ bei Monatlich: Tag 1/8/15/22 oder N-ter Montag des Monats. */
  monthlyMode: 'fixedDays' | 'nthMonday';
}

export const DEFAULT_SETTINGS: ScheduleSettings = { intervalDays: 2, monthlyMode: 'fixedDays' };

/** Die Felder einer Karte, die für die Planung nötig sind. */
export interface ScheduleCard {
  frequency: Frequency;
  when: string;
  /** Tag, an dem die Karte angezeigt wird (durch Verschieben/Drag & Drop änderbar). */
  nextDue: ISODate;
  /** Reguläres Fach laut Rhythmus (bleibt beim Verschieben erhalten). */
  anchor: ISODate;
  postponedCount: number;
  lastDone?: ISODate;
}

export class ScheduleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScheduleError';
  }
}

// ---------------------------------------------------------------------------
// Datums-Helfer

const DAY_MS = 86_400_000;
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function toUTC(date: ISODate): number {
  const m = ISO_RE.exec(date);
  if (!m) throw new ScheduleError(`Ungültiges Datum: „${date}“`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function fromYMD(year: number, month: number, day: number): ISODate {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function fromUTC(ms: number): ISODate {
  const d = new Date(ms);
  return fromYMD(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** Heutiger lokaler Kalendertag. */
export function todayISO(now: Date = new Date()): ISODate {
  return fromYMD(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromUTC(toUTC(date) + days * DAY_MS);
}

/** Anzahl Tage von `from` bis `to` (positiv, wenn `to` später liegt). */
export function diffDays(from: ISODate, to: ISODate): number {
  return Math.round((toUTC(to) - toUTC(from)) / DAY_MS);
}

/** ISO-Wochentag: 1 = Montag … 7 = Sonntag. */
function isoWeekday(date: ISODate): number {
  return ((new Date(toUTC(date)).getUTCDay() + 6) % 7) + 1;
}

function ymd(date: ISODate): { year: number; month: number } {
  const d = new Date(toUTC(date));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

function maxDate(a: ISODate, b: ISODate): ISODate {
  return a > b ? a : b; // YYYY-MM-DD ist lexikografisch sortierbar
}

// ---------------------------------------------------------------------------
// Parsen

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const MONTH_ABBR = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const MONTH_NAMES = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

export function parseFrequency(value: string): Frequency {
  // Bindestrich, Minus oder Halbgeviertstrich in „Alle 2–3 Tage“ akzeptieren
  const normalized = value.trim().replace(/\s*[-‐‑‒—−]\s*/g, '–');
  const found = FREQUENCIES.find((f) => f === normalized);
  if (!found) {
    throw new ScheduleError(`Unbekannte Häufigkeit „${value}“ (erlaubt: ${FREQUENCIES.join(', ')})`);
  }
  return found;
}

export function parseTimeOfDay(value: string): TimeOfDay {
  const found = TIMES_OF_DAY.find((t) => t === value.trim());
  if (!found) {
    throw new ScheduleError(`Unbekannte Tageszeit „${value}“ (erlaubt: ${TIMES_OF_DAY.join(', ')})`);
  }
  return found;
}

/** `Mo` … `So` → 1 … 7 */
export function parseWeekday(value: string): number {
  const i = WEEKDAYS.indexOf(value.trim());
  if (i < 0) throw new ScheduleError(`Unbekannter Wochentag „${value}“ (erlaubt: ${WEEKDAYS.join(', ')})`);
  return i + 1;
}

/** `Woche 1` … `Woche 4` → 1 … 4 */
export function parseWeekOfMonth(value: string): number {
  const m = /^Woche\s*([1-4])$/.exec(value.trim());
  if (!m) throw new ScheduleError(`Unbekannte Monatswoche „${value}“ (erlaubt: Woche 1 bis Woche 4)`);
  return Number(m[1]);
}

/** `Jan / Apr / Jul / Okt` → [1, 4, 7, 10] (sortiert, ohne Duplikate) */
export function parseMonthList(value: string): number[] {
  const parts = value.split('/').map((p) => p.trim());
  const months = parts.map((p) => {
    const i = MONTH_ABBR.indexOf(p);
    if (i < 0) {
      throw new ScheduleError(`Unbekannter Monat „${p}“ in „${value}“ (erlaubt: ${MONTH_ABBR.join(', ')})`);
    }
    return i + 1;
  });
  return [...new Set(months)].sort((a, b) => a - b);
}

/** `Januar` … `Dezember` → 1 … 12 */
export function parseMonthName(value: string): number {
  const i = MONTH_NAMES.indexOf(value.trim());
  if (i < 0) throw new ScheduleError(`Unbekannter Monat „${value}“ (erwartet ausgeschrieben, z. B. „März“)`);
  return i + 1;
}

/**
 * Prüft, ob „Wann“ zur Häufigkeit passt. Gibt `null` zurück, wenn alles stimmt,
 * sonst eine Fehlermeldung für die Problemzeilen-Liste beim Import.
 */
export function validateWhen(frequency: Frequency, when: string): string | null {
  try {
    parseWhen(frequency, when);
    return null;
  } catch (e) {
    if (e instanceof ScheduleError) return `${frequency}: ${e.message}`;
    throw e;
  }
}

type ParsedWhen =
  | { kind: 'interval'; days: number | 'setting' }
  | { kind: 'weekly'; weekday: number }
  | { kind: 'biweekly'; weekday: number }
  | { kind: 'monthly'; week: number }
  | { kind: 'months'; months: number[] };

function parseWhen(frequency: Frequency, when: string): ParsedWhen {
  switch (frequency) {
    case 'Täglich':
      parseTimeOfDay(when);
      return { kind: 'interval', days: 1 };
    case 'Alle 2–3 Tage':
      parseTimeOfDay(when);
      return { kind: 'interval', days: 'setting' };
    case 'Wöchentlich':
      return { kind: 'weekly', weekday: parseWeekday(when) };
    case 'Alle 2 Wochen':
      return { kind: 'biweekly', weekday: parseWeekday(when) };
    case 'Monatlich':
      return { kind: 'monthly', week: parseWeekOfMonth(when) };
    case 'Vierteljährlich':
    case 'Halbjährlich':
      return { kind: 'months', months: parseMonthList(when) };
    case 'Jährlich':
      return { kind: 'months', months: [parseMonthName(when)] };
  }
}

// ---------------------------------------------------------------------------
// Fächer berechnen

/** Erster Tag mit Wochentag `weekday`, der echt nach `after` liegt. */
function nextWeekdayAfter(after: ISODate, weekday: number): ISODate {
  const delta = ((weekday - isoWeekday(after) + 6) % 7) + 1; // 1..7
  return addDays(after, delta);
}

/** Fach von „Woche N“ in einem bestimmten Monat. */
function monthlySlot(year: number, month: number, week: number, mode: ScheduleSettings['monthlyMode']): ISODate {
  if (mode === 'fixedDays') return fromYMD(year, month, 1 + 7 * (week - 1));
  const first = fromYMD(year, month, 1);
  const firstMonday = addDays(first, (8 - isoWeekday(first)) % 7);
  return addDays(firstMonday, 7 * (week - 1));
}

/** Erstes Fach mit festem Termin, das echt nach `after` liegt. */
function slotAfter(parsed: ParsedWhen, after: ISODate, anchor: ISODate | null, settings: ScheduleSettings): ISODate {
  switch (parsed.kind) {
    case 'interval':
      throw new Error('Intervall-Karten haben keine festen Fächer');

    case 'weekly':
      return nextWeekdayAfter(after, parsed.weekday);

    case 'biweekly': {
      if (!anchor) return nextWeekdayAfter(after, parsed.weekday);
      // Falls der Anker nicht (mehr) auf dem Wochentag liegt, z. B. nach Änderung
      // von „Wann“ beim Re-Import: auf den nächsten passenden Tag ab Anker ausrichten.
      const base = isoWeekday(anchor) === parsed.weekday ? anchor : nextWeekdayAfter(addDays(anchor, -1), parsed.weekday);
      if (base > after) return base;
      const periods = Math.floor(diffDays(base, after) / 14) + 1;
      return addDays(base, 14 * periods);
    }

    case 'monthly': {
      let { year, month } = ymd(after);
      for (;;) {
        const slot = monthlySlot(year, month, parsed.week, settings.monthlyMode);
        if (slot > after) return slot;
        if (++month > 12) { month = 1; year++; }
      }
    }

    case 'months': {
      let { year, month } = ymd(after);
      for (let i = 0; i <= 24; i++) {
        const slot = fromYMD(year, month, 1);
        if (slot > after && parsed.months.includes(month)) return slot;
        if (++month > 12) { month = 1; year++; }
      }
      throw new ScheduleError('Keine Monate angegeben');
    }
  }
}

/** Erstes Fach ab heute (heute eingeschlossen) für eine neu importierte Karte. */
export function initialDue(
  card: Pick<ScheduleCard, 'frequency' | 'when'>,
  today: ISODate,
  settings: ScheduleSettings = DEFAULT_SETTINGS,
): ISODate {
  const parsed = parseWhen(card.frequency, card.when);
  if (parsed.kind === 'interval') return today;
  return slotAfter(parsed, addDays(today, -1), null, settings);
}

/**
 * Nächstes Fach nach dem Erledigen.
 * - Täglich / Alle 2–3 Tage: doneDate + 1 bzw. + Intervall.
 * - Feste Termine: erstes reguläres Fach nach dem späteren von Anker und doneDate.
 */
export function nextDueAfterDone(
  card: Pick<ScheduleCard, 'frequency' | 'when' | 'anchor'>,
  doneDate: ISODate,
  settings: ScheduleSettings = DEFAULT_SETTINGS,
): ISODate {
  const parsed = parseWhen(card.frequency, card.when);
  if (parsed.kind === 'interval') {
    return addDays(doneDate, parsed.days === 'setting' ? settings.intervalDays : parsed.days);
  }
  return slotAfter(parsed, maxDate(card.anchor, doneDate), card.anchor, settings);
}

/** Karte erledigt: neues Fach (nextDue und Anker), lastDone setzen, Verschiebe-Zähler zurücksetzen. */
export function markDone<T extends ScheduleCard>(card: T, doneDate: ISODate, settings: ScheduleSettings = DEFAULT_SETTINGS): T {
  const next = nextDueAfterDone(card, doneDate, settings);
  return { ...card, nextDue: next, anchor: next, lastDone: doneDate, postponedCount: 0 };
}

/** Karte auf morgen verschieben. Der Anker bleibt erhalten. */
export function postpone<T extends ScheduleCard>(card: T, today: ISODate): T {
  return { ...card, nextDue: addDays(today, 1), postponedCount: card.postponedCount + 1 };
}

/** Wie viele Tage die Karte überfällig ist (0, wenn heute oder später fällig). */
export function overdueDays(card: Pick<ScheduleCard, 'nextDue'>, today: ISODate): number {
  return Math.max(0, diffDays(card.nextDue, today));
}
