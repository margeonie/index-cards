/**
 * Aktionen der Heute-Ansicht: Erledigen, Verschieben, Rückgängig.
 * Jede Aktion läuft in einer Transaktion und liefert ein Token zum Rückgängigmachen.
 */
import { db, getSettings, newId, type AppDB } from './db';
import type { Card } from './model';
import { initialDue, markDone, postpone, type ISODate } from './schedule';

export type ActionKind = 'done' | 'morning' | 'postponed' | 'moved' | 'activated' | 'deactivated';

export interface UndoToken {
  kind: ActionKind;
  /** Karte vor der Aktion. */
  before: Card;
  /** Karte nach der Aktion. */
  after: Card;
  logId?: string;
}

function isTwiceDaily(card: Card): boolean {
  return (card.frequency === 'Täglich' || card.frequency === 'Alle 2–3 Tage') && card.when === 'Morgens & abends';
}

async function load(database: AppDB, id: string): Promise<Card> {
  const card = await database.cards.get(id);
  if (!card) throw new Error('Karte nicht gefunden');
  return card;
}

/**
 * Karte erledigt. Bei „Morgens & abends“ (heute fällig, Morgen-Teil offen) wird nur der
 * Morgen-Teil abgehakt; erst der Abend-Teil plant die Karte weiter.
 */
export async function completeCard(id: string, today: ISODate, database: AppDB = db): Promise<UndoToken> {
  return database.transaction('rw', database.cards, database.log, database.meta, async () => {
    const before = await load(database, id);

    if (isTwiceDaily(before) && before.nextDue === today && before.morningDone !== today) {
      const after: Card = { ...before, morningDone: today };
      await database.cards.put(after);
      return { kind: 'morning', before, after };
    }

    const { morningDone: _ignored, ...rest } = markDone(before, today, await getSettings(database));
    const after: Card = rest;
    const logId = newId();
    await database.cards.put(after);
    await database.log.add({ id: logId, cardId: id, date: today, action: 'done' });
    return { kind: 'done', before, after, logId };
  });
}

/** Karte auf morgen verschieben (Anker bleibt). */
export async function postponeCard(id: string, today: ISODate, database: AppDB = db): Promise<UndoToken> {
  return database.transaction('rw', database.cards, database.log, async () => {
    const before = await load(database, id);
    const after = postpone(before, today);
    const logId = newId();
    await database.cards.put(after);
    await database.log.add({ id: logId, cardId: id, date: today, action: 'postponed' });
    return { kind: 'postponed', before, after, logId };
  });
}

/** Macht eine Aktion rückgängig: alte Karte zurück, Log-Eintrag entfernen. */
export async function undoAction(token: UndoToken, database: AppDB = db): Promise<void> {
  await database.transaction('rw', database.cards, database.log, async () => {
    await database.cards.put(token.before);
    if (token.logId) await database.log.delete(token.logId);
  });
}

/**
 * Karte einmalig auf einen anderen Tag legen (Wochenansicht, Alle Karten).
 * Nur `nextDue` ändert sich; der Anker bleibt, damit der Rhythmus erhalten bleibt.
 */
export async function moveCard(id: string, date: ISODate, today: ISODate, database: AppDB = db): Promise<UndoToken> {
  if (date < today) throw new Error('Karten können nicht in die Vergangenheit gelegt werden');
  return database.transaction('rw', database.cards, async () => {
    const before = await load(database, id);
    const after: Card = { ...before, nextDue: date };
    await database.cards.put(after);
    return { kind: 'moved', before, after };
  });
}

/**
 * Karte aktiv oder inaktiv schalten. Wird eine Karte aktiviert, deren Fach in der
 * Vergangenheit liegt, bekommt sie ein neues erstes Fach ab heute (statt „überfällig seit 200 Tagen“).
 */
export async function setCardActive(id: string, active: boolean, today: ISODate, database: AppDB = db): Promise<UndoToken> {
  return database.transaction('rw', database.cards, database.meta, async () => {
    const before = await load(database, id);
    let after: Card = { ...before, active };
    if (active && before.nextDue < today) {
      const due = initialDue(before, today, await getSettings(database));
      after = { ...after, nextDue: due, anchor: due };
    }
    await database.cards.put(after);
    return { kind: active ? 'activated' : 'deactivated', before, after };
  });
}
