import type { ISODate, ScheduleCard } from './schedule';

export interface Card extends ScheduleCard {
  id: string;
  title: string;
  minutes: number;
  area: string;
  notes: string;
  active: boolean;
}

export interface LogEntry {
  id: string;
  cardId: string;
  date: ISODate;
  action: 'done' | 'postponed' | 'skipped';
}
