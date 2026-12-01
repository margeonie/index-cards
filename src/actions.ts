/**
 * Aktionen der Heute-Ansicht: Erledigen, Verschieben, Rückgängig.
 * Jede Aktion läuft in einer Transaktion und liefert ein Token zum Rückgängigmachen.
 */
import { db, getSettings, newId, type AppDB } from './db';
import type { Card } from './model';
import { markDone, postpone, type ISODate } from './schedule';

export type ActionKind = 'done' | 'morning' | 'postponed';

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
