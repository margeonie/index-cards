import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { completeCard } from './actions';
import {
  backupAgeText,
  backupFileName,
  createBackup,
  isBackupJson,
  needsBackupReminder,
  parseBackup,
  type Backup,
} from './backup';
import { AppDB, exportBackup, getLastBackup, getSettings, restoreBackup, saveSettings } from './db';
import type { Card } from './model';

const NOW = new Date(2026, 11, 1, 20, 15);
const SETTINGS = { intervalDays: 3, monthlyMode: 'nthMonday' } as const;

function card(id: string, extra: Partial<Card> = {}): Card {
  return {
    id, title: `Karte ${id}`, frequency: 'Wöchentlich', when: 'Fr', minutes: 10, area: 'Küche', notes: '',
    active: true, nextDue: '2026-12-04', anchor: '2026-12-04', postponedCount: 0, ...extra,
  };
}

function sample(): Backup {
  return createBackup(
    [card('a'), card('b', { frequency: 'Täglich', when: 'Morgens & abends', lastDone: '2026-11-30', morningDone: '2026-12-01' })],
    [{ id: 'l1', cardId: 'a', date: '2026-11-27', action: 'done' }],
    SETTINGS,
    NOW,
  );
}

const text = (b: unknown) => JSON.stringify(b);
const errorOf = (b: unknown) => {
  const r = parseBackup(text(b));
  return 'error' in r ? r.error : null;
};

describe('createBackup / parseBackup', () => {
  it('Rundreise: was exportiert wird, kommt unverändert zurück', () => {
    const b = sample();
    expect(parseBackup(text(b))).toEqual({ backup: b });
  });

  it('Dateiname mit Datum', () => {
    expect(backupFileName('2026-12-01')).toBe('karteikarten-backup-2026-12-01.json');
  });

  it('erkennt Backups gegenüber Aufgabenlisten', () => {
    expect(isBackupJson(text(sample()))).toBe(true);
    expect(isBackupJson('[{"title":"A"}]')).toBe(false);
    expect(isBackupJson('Aufgabe,Häufigkeit')).toBe(false);
  });

  it('lehnt kaputte oder fremde Dateien ab', () => {
    expect(parseBackup('{kaputt')).toEqual({ error: 'Die Datei ist kein gültiges JSON.' });
    expect(errorOf({ cards: [] })).toMatch(/kein Backup/);
    expect(errorOf({ ...sample(), version: 99 })).toMatch(/neueren Version/);
    expect(errorOf({ ...sample(), log: undefined })).toMatch(/fehlen/);
  });

  it('nennt die fehlerhafte Karte', () => {
    expect(errorOf({ ...sample(), cards: [card('a', { nextDue: '1.12.2026' })] })).toMatch(/„Karte a“.*Fälligkeit/);
    expect(errorOf({ ...sample(), cards: [card('a', { when: 'Morgens' })] })).toMatch(/„Karte a“.*Morgens/);
    expect(errorOf({ ...sample(), cards: [card('a', { frequency: 'Ab und zu' as Card['frequency'] })] })).toMatch(/Häufigkeit/);
    expect(errorOf({ ...sample(), cards: [card('a'), card('a')] })).toMatch(/doppelt/);
  });

  it('prüft die Historie', () => {
    expect(errorOf({ ...sample(), log: [{ id: 'x', cardId: 'zzz', date: '2026-12-01', action: 'done' }] })).toMatch(/keiner Karte/);
    expect(errorOf({ ...sample(), log: [{ id: 'x', cardId: 'a', date: '2026-12-01', action: 'gelöscht' }] })).toMatch(/unbekannte Aktion/);
  });

  it('fehlende Einstellungen → Standard; ungültige → Fehler', () => {
    const { settings: _s, ...withoutSettings } = sample();
    const r = parseBackup(text(withoutSettings));
    expect('backup' in r && r.backup.settings).toEqual({ intervalDays: 2, monthlyMode: 'fixedDays' });
    expect(errorOf({ ...sample(), settings: { intervalDays: 5 } })).toMatch(/Einstellungen/);
  });
});

describe('Erinnerung', () => {
  it('ohne Karten keine Erinnerung', () => {
    expect(needsBackupReminder(null, '2026-12-01', 0)).toBe(false);
  });
  it('noch nie gesichert → erinnern', () => {
    expect(needsBackupReminder(null, '2026-12-01', 5)).toBe(true);
  });
  it('bis 14 Tage still, ab dem 15. Tag erinnern', () => {
    expect(needsBackupReminder('2026-11-17', '2026-12-01', 5)).toBe(false);
    expect(needsBackupReminder('2026-11-16', '2026-12-01', 5)).toBe(true);
  });
  it('Text', () => {
    expect(backupAgeText(null, '2026-12-01')).toBe('Noch kein Backup');
    expect(backupAgeText('2026-12-01', '2026-12-01')).toBe('Letztes Backup: heute');
    expect(backupAgeText('2026-11-30', '2026-12-01')).toBe('Letztes Backup: gestern');
    expect(backupAgeText('2026-11-11', '2026-12-01')).toBe('Letztes Backup: vor 20 Tagen');
  });
});

describe('Export und Wiederherstellung in der Datenbank', () => {
  const dbs: AppDB[] = [];
  const fresh = (name: string) => {
    const d = new AppDB(`backup-${name}-${Math.random()}`);
    dbs.push(d);
    return d;
  };
  afterEach(async () => {
    await Promise.all(dbs.splice(0).map((d) => d.delete()));
  });

  it('Export → Wiederherstellung auf anderem Gerät ergibt dieselben Daten', async () => {
    const source = fresh('source');
    await source.cards.bulkAdd(sample().cards);
    await saveSettings(SETTINGS, source);
    await completeCard('a', '2026-12-04', source);

    const exported = await exportBackup(NOW, source);
    const parsed = parseBackup(JSON.stringify(exported));
    if (!('backup' in parsed)) throw new Error(parsed.error);

    const target = fresh('target');
    await target.cards.add(card('alt'));
    await restoreBackup(parsed.backup, target);

    expect(await target.cards.orderBy('id').toArray()).toEqual(await source.cards.orderBy('id').toArray());
    expect(await target.log.toArray()).toEqual(await source.log.toArray());
    expect(await getSettings(target)).toEqual(SETTINGS);
    expect(await target.cards.get('alt')).toBeUndefined();
    expect(await getLastBackup(target)).toBe('2026-12-01');
  });

  it('schlägt die Wiederherstellung fehl, bleiben die alten Daten erhalten', async () => {
    const target = fresh('atomic');
    await target.cards.add(card('alt'));
    const broken = { ...sample(), log: [sample().log[0], sample().log[0]] }; // doppelte Log-id → bulkAdd scheitert
    await expect(restoreBackup(broken, target)).rejects.toThrow();
    expect(await target.cards.get('alt')).toBeDefined();
    expect(await target.cards.count()).toBe(1);
  });
});
