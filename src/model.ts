import type { ISODate, ScheduleCard } from './schedule';

export interface Card extends ScheduleCard {
  id: string;
  title: string;
  minutes: number;
  area: string;
  notes: string;
  active: boolean;
  /** Bei „Morgens & abends“: Tag, an dem der Morgen-Teil erledigt wurde. */
  morningDone?: ISODate;
}

export interface LogEntry {
  id: string;
  cardId: string;
  date: ISODate;
  action: 'done' | 'postponed' | 'skipped';
}
