/** Kleine DOM-Helfer. Texte immer über textContent/append, nie innerHTML mit Daten. */
import type { Frequency, ISODate } from './schedule';

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { dataset?: Record<string, string> } = {},
  ...children: (Node | string | false | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  const { dataset, ...rest } = props;
  Object.assign(node, rest);
  if (dataset) Object.assign(node.dataset, dataset);
  for (const child of children) if (child) node.append(child);
  return node;
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

const WEEKDAYS_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WEEKDAYS_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

function parts(date: ISODate): { y: number; m: number; d: number; wd: number } {
  const [y, m, d] = date.split('-').map(Number);
  return { y, m, d, wd: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

/** „Fr 11.12.“ */
export function formatShort(date: ISODate): string {
  const { m, d, wd } = parts(date);
  return `${WEEKDAYS_SHORT[wd]} ${d}.${m}.`;
}

/** „Dienstag, 1. Dezember“ */
export function formatLong(date: ISODate): string {
  const { m, d, wd } = parts(date);
  return `${WEEKDAYS_LONG[wd]}, ${d}. ${MONTHS[m - 1]}`;
}

const FREQUENCY_CLASS: Record<Frequency, string> = {
  'Täglich': 'f-taeglich',
  'Alle 2–3 Tage': 'f-alle-2-3-tage',
  'Wöchentlich': 'f-woechentlich',
  'Alle 2 Wochen': 'f-alle-2-wochen',
  'Monatlich': 'f-monatlich',
  'Vierteljährlich': 'f-vierteljaehrlich',
  'Halbjährlich': 'f-halbjaehrlich',
  'Jährlich': 'f-jaehrlich',
};

export function frequencyClass(frequency: Frequency): string {
  return FREQUENCY_CLASS[frequency];
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
