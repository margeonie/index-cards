import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { completeCard, moveCard, postponeCard, setCardActive, undoAction } from './actions';
import { AppDB } from './db';
import type { Card } from './model';
import type { Frequency } from './schedule';

const TODAY = '2026-12-01'; // Di
let database: AppDB;
let n = 0;

async function setup(frequency: Frequency, when: string, nextDue = TODAY, anchor = nextDue): Promise<Card> {
  database = new AppDB(`actions-${++n}`);
  const card: Card = {
    id: 'k1', title: 'Testkarte', frequency, when, minutes: 10, area: 'Küche', notes: '', active: true,
    nextDue, anchor, postponedCount: 0,
  };
  await database.cards.put(card);
  return card;
}

afterEach(async () => {
  await database?.delete();
});

describe('completeCard', () => {
  it('plant die Karte weiter und schreibt einen Log-Eintrag', async () => {
    await setup('Wöchentlich', 'Di');
    const token = await completeCard('k1', TODAY, database);
    expect(token.kind).toBe('done');
    expect(await database.cards.get('k1')).toMatchObject({ nextDue: '2026-12-08', anchor: '2026-12-08', lastDone: TODAY });
    expect(await database.log.toArray()).toMatchObject([{ cardId: 'k1', date: TODAY, action: 'done' }]);
  });

  it('nutzt die gespeicherten Einstellungen (Alle 2–3 Tage = 3)', async () => {
    await setup('Alle 2–3 Tage', 'Abends');
    await database.meta.put({ key: 'settings', value: { intervalDays: 3 } });
    await completeCard('k1', TODAY, database);
    expect((await database.cards.get('k1'))?.nextDue).toBe('2026-12-04');
  });

  it('„Morgens & abends“: erst Morgen-Teil, dann Abend-Teil plant weiter', async () => {
    await setup('Täglich', 'Morgens & abends');
    const morning = await completeCard('k1', TODAY, database);
    expect(morning.kind).toBe('morning');
    expect(await database.cards.get('k1')).toMatchObject({ nextDue: TODAY, morningDone: TODAY });
    expect(await database.log.count()).toBe(0);

    const evening = await completeCard('k1', TODAY, database);
    expect(evening.kind).toBe('done');
    const card = await database.cards.get('k1');
    expect(card).toMatchObject({ nextDue: '2026-12-02', lastDone: TODAY });
    expect(card?.morningDone).toBeUndefined();
    expect(await database.log.count()).toBe(1);
  });

  it('„Morgens & abends“ überfällig: ein Erledigen reicht', async () => {
    await setup('Täglich', 'Morgens & abends', '2026-11-29');
    expect((await completeCard('k1', TODAY, database)).kind).toBe('done');
    expect((await database.cards.get('k1'))?.nextDue).toBe('2026-12-02');
  });
});

describe('postponeCard', () => {
  it('auf morgen, Anker bleibt, Log-Eintrag', async () => {
    await setup('Alle 2 Wochen', 'Di');
    await postponeCard('k1', TODAY, database);
    expect(await database.cards.get('k1')).toMatchObject({ nextDue: '2026-12-02', anchor: TODAY, postponedCount: 1 });
    expect(await database.log.toArray()).toMatchObject([{ action: 'postponed' }]);
  });
});

describe('undoAction', () => {
  it('stellt Karte und Log nach Erledigen wieder her', async () => {
    const original = await setup('Monatlich', 'Woche 1');
    const token = await completeCard('k1', TODAY, database);
    await undoAction(token, database);
    expect(await database.cards.get('k1')).toEqual(original);
    expect(await database.log.count()).toBe(0);
  });

  it('stellt Karte und Log nach Verschieben wieder her', async () => {
    const original = await setup('Täglich', 'Abends');
    await undoAction(await postponeCard('k1', TODAY, database), database);
    expect(await database.cards.get('k1')).toEqual(original);
    expect(await database.log.count()).toBe(0);
  });

  it('nimmt den Morgen-Teil zurück', async () => {
    const original = await setup('Täglich', 'Morgens & abends');
    await undoAction(await completeCard('k1', TODAY, database), database);
    expect(await database.cards.get('k1')).toEqual(original);
  });
});

describe('moveCard', () => {
  it('ändert nur nextDue, Anker bleibt; Rückgängig stellt her', async () => {
    const original = await setup('Alle 2 Wochen', 'Fr', '2026-12-04');
    const token = await moveCard('k1', '2026-12-06', TODAY, database);
    expect(await database.cards.get('k1')).toMatchObject({ nextDue: '2026-12-06', anchor: '2026-12-04', postponedCount: 0 });
    // Erledigt am neuen Tag → zurück ins 14-Tage-Raster vom Anker
    expect((await completeCard('k1', '2026-12-06', database)).after.nextDue).toBe('2026-12-18');
    await database.cards.put(token.after);
    await undoAction(token, database);
    expect(await database.cards.get('k1')).toEqual(original);
  });

  it('nicht in die Vergangenheit', async () => {
    await setup('Täglich', 'Morgens');
    await expect(moveCard('k1', '2026-11-30', TODAY, database)).rejects.toThrow(/Vergangenheit/);
  });
});

describe('setCardActive', () => {
  it('deaktivieren ändert sonst nichts', async () => {
    await setup('Wöchentlich', 'Fr', '2026-12-04');
    await setCardActive('k1', false, TODAY, database);
    expect(await database.cards.get('k1')).toMatchObject({ active: false, nextDue: '2026-12-04' });
  });

  it('aktivieren mit Fach in der Vergangenheit → neues erstes Fach ab heute', async () => {
    await setup('Wöchentlich', 'Fr', '2026-06-05');
    await database.cards.update('k1', { active: false });
    const token = await setCardActive('k1', true, TODAY, database);
    expect(token.kind).toBe('activated');
    expect(await database.cards.get('k1')).toMatchObject({ active: true, nextDue: '2026-12-04', anchor: '2026-12-04' });
  });

  it('aktivieren mit Fach in der Zukunft → Fach bleibt', async () => {
    await setup('Halbjährlich', 'Apr / Okt', '2027-04-01');
    await database.cards.update('k1', { active: false });
    await setCardActive('k1', true, TODAY, database);
    expect((await database.cards.get('k1'))?.nextDue).toBe('2027-04-01');
  });
});
