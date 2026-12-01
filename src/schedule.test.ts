import { describe, expect, it } from 'vitest';
import {
  addDays,
  diffDays,
  initialDue,
  markDone,
  nextDueAfterDone,
  overdueDays,
  parseFrequency,
  parseMonthList,
  parseMonthName,
  parseWeekOfMonth,
  parseWeekday,
  postpone,
  todayISO,
  validateWhen,
  type Frequency,
  type ScheduleCard,
  type ScheduleSettings,
} from './schedule';

// Referenz: 2026-12-01 ist ein Dienstag.
const DEFAULTS: ScheduleSettings = { intervalDays: 2, monthlyMode: 'fixedDays' };
const NTH_MONDAY: ScheduleSettings = { intervalDays: 2, monthlyMode: 'nthMonday' };

function card(frequency: Frequency, when: string, anchor: string, nextDue = anchor): ScheduleCard {
  return { frequency, when, anchor, nextDue, postponedCount: 0 };
}

// ---------------------------------------------------------------------------
describe('Datums-Helfer (lokale Kalendertage, YYYY-MM-DD)', () => {
  it('addDays über Monats- und Jahreswechsel', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('addDays im Schaltjahr', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });

  it('addDays über Zeitumstellung (Sommer-/Winterzeit)', () => {
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26');
  });

  it('diffDays zählt Kalendertage', () => {
    expect(diffDays('2026-12-01', '2027-01-01')).toBe(31);
    expect(diffDays('2028-02-01', '2028-03-01')).toBe(29);
    expect(diffDays('2026-12-05', '2026-12-01')).toBe(-4);
  });

  it('todayISO nimmt den lokalen Kalendertag, nicht UTC', () => {
    expect(todayISO(new Date(2026, 11, 1, 0, 5))).toBe('2026-12-01');
    expect(todayISO(new Date(2026, 11, 1, 23, 55))).toBe('2026-12-01');
  });
});

// ---------------------------------------------------------------------------
describe('Parsen von Häufigkeit und „Wann“', () => {
  it('Häufigkeit: alle acht Werte, Bindestrich wird zu Gedankenstrich', () => {
    for (const f of [
      'Täglich',
      'Alle 2–3 Tage',
      'Wöchentlich',
      'Alle 2 Wochen',
      'Monatlich',
      'Vierteljährlich',
      'Halbjährlich',
      'Jährlich',
    ]) {
      expect(parseFrequency(f)).toBe(f);
    }
    expect(parseFrequency('Alle 2-3 Tage')).toBe('Alle 2–3 Tage');
    expect(parseFrequency('  Wöchentlich ')).toBe('Wöchentlich');
    expect(() => parseFrequency('Zweiwöchentlich')).toThrow();
  });

  it('Wochentag: Mo..So → 1..7', () => {
    expect(parseWeekday('Mo')).toBe(1);
    expect(parseWeekday('Fr')).toBe(5);
    expect(parseWeekday('So')).toBe(7);
    expect(() => parseWeekday('Freitag')).toThrow();
  });

  it('Woche des Monats: Woche 1..4', () => {
    expect(parseWeekOfMonth('Woche 1')).toBe(1);
    expect(parseWeekOfMonth('Woche 4')).toBe(4);
    expect(() => parseWeekOfMonth('Woche 5')).toThrow();
  });

  it('Monatsliste (Kürzel, mit oder ohne Leerzeichen)', () => {
    expect(parseMonthList('Jan / Apr / Jul / Okt')).toEqual([1, 4, 7, 10]);
    expect(parseMonthList('Mär / Sep')).toEqual([3, 9]);
    expect(parseMonthList('Feb/Mai/Aug/Nov')).toEqual([2, 5, 8, 11]);
    expect(() => parseMonthList('Jan / Foo')).toThrow();
  });

  it('ausgeschriebener Monat', () => {
    expect(parseMonthName('Januar')).toBe(1);
    expect(parseMonthName('März')).toBe(3);
    expect(parseMonthName('Dezember')).toBe(12);
    expect(() => parseMonthName('Mrz')).toThrow();
  });

  it('validateWhen: passende Kombinationen ok, Problemzeilen liefern eine Meldung', () => {
    expect(validateWhen('Täglich', 'Morgens')).toBeNull();
    expect(validateWhen('Täglich', 'Morgens & abends')).toBeNull();
    expect(validateWhen('Alle 2–3 Tage', 'Jederzeit')).toBeNull();
    expect(validateWhen('Wöchentlich', 'Sa')).toBeNull();
    expect(validateWhen('Monatlich', 'Woche 3')).toBeNull();
    expect(validateWhen('Vierteljährlich', 'Jan / Apr / Jul / Okt')).toBeNull();
    expect(validateWhen('Jährlich', 'Januar')).toBeNull();

    expect(validateWhen('Täglich', 'Mittags')).toMatch(/Mittags/);
    expect(validateWhen('Wöchentlich', 'Morgens')).toMatch(/Morgens/);
    expect(validateWhen('Jährlich', 'Jan / Jul')).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
describe('initialDue (erstes Fach ab heute, heute eingeschlossen)', () => {
  const today = '2026-12-01'; // Di

  it('Täglich und Alle 2–3 Tage: heute', () => {
    expect(initialDue({ frequency: 'Täglich', when: 'Morgens' }, today, DEFAULTS)).toBe(today);
    expect(initialDue({ frequency: 'Alle 2–3 Tage', when: 'Abends' }, today, DEFAULTS)).toBe(today);
  });

  it('Wöchentlich: nächster passender Wochentag, heute zählt mit', () => {
    expect(initialDue({ frequency: 'Wöchentlich', when: 'Fr' }, today, DEFAULTS)).toBe('2026-12-04');
    expect(initialDue({ frequency: 'Wöchentlich', when: 'Di' }, today, DEFAULTS)).toBe('2026-12-01');
    expect(initialDue({ frequency: 'Wöchentlich', when: 'Mo' }, today, DEFAULTS)).toBe('2026-12-07');
  });

  it('Alle 2 Wochen: nächster passender Wochentag', () => {
    expect(initialDue({ frequency: 'Alle 2 Wochen', when: 'Fr' }, today, DEFAULTS)).toBe('2026-12-04');
  });

  it('Monatlich (Tag 1/8/15/22)', () => {
    expect(initialDue({ frequency: 'Monatlich', when: 'Woche 1' }, today, DEFAULTS)).toBe('2026-12-01');
    expect(initialDue({ frequency: 'Monatlich', when: 'Woche 2' }, today, DEFAULTS)).toBe('2026-12-08');
    // Fach dieses Monats schon vorbei → Folgemonat, über den Jahreswechsel
    expect(initialDue({ frequency: 'Monatlich', when: 'Woche 1' }, '2026-12-02', DEFAULTS)).toBe('2027-01-01');
  });

  it('Monatlich (N-ter Montag des Monats)', () => {
    expect(initialDue({ frequency: 'Monatlich', when: 'Woche 1' }, today, NTH_MONDAY)).toBe('2026-12-07');
    expect(initialDue({ frequency: 'Monatlich', when: 'Woche 1' }, '2026-12-08', NTH_MONDAY)).toBe('2027-01-04');
  });

  it('Vierteljährlich / Halbjährlich: 1. des nächsten aufgeführten Monats', () => {
    expect(initialDue({ frequency: 'Vierteljährlich', when: 'Jan / Apr / Jul / Okt' }, today, DEFAULTS)).toBe('2027-01-01');
    expect(initialDue({ frequency: 'Halbjährlich', when: 'Mär / Sep' }, today, DEFAULTS)).toBe('2027-03-01');
    expect(initialDue({ frequency: 'Vierteljährlich', when: 'Mär / Jun / Sep / Dez' }, today, DEFAULTS)).toBe('2026-12-01');
  });

  it('Jährlich: 1. des Monats, dieses oder nächstes Jahr', () => {
    expect(initialDue({ frequency: 'Jährlich', when: 'Dezember' }, today, DEFAULTS)).toBe('2026-12-01');
    expect(initialDue({ frequency: 'Jährlich', when: 'Dezember' }, '2026-12-02', DEFAULTS)).toBe('2027-12-01');
    expect(initialDue({ frequency: 'Jährlich', when: 'November' }, today, DEFAULTS)).toBe('2027-11-01');
  });

  it('wirft bei ungültigem „Wann“', () => {
    expect(() => initialDue({ frequency: 'Wöchentlich', when: 'Morgens' }, today, DEFAULTS)).toThrow();
  });
});

// ---------------------------------------------------------------------------
describe('nextDueAfterDone', () => {
  describe('Täglich: morgen', () => {
    it('normal', () => {
      expect(nextDueAfterDone(card('Täglich', 'Morgens', '2026-12-01'), '2026-12-01', DEFAULTS)).toBe('2026-12-02');
    });
    it('Jahreswechsel', () => {
      expect(nextDueAfterDone(card('Täglich', 'Abends', '2026-12-31'), '2026-12-31', DEFAULTS)).toBe('2027-01-01');
    });
    it('Schaltjahr und Nicht-Schaltjahr', () => {
      expect(nextDueAfterDone(card('Täglich', 'Jederzeit', '2028-02-28'), '2028-02-28', DEFAULTS)).toBe('2028-02-29');
      expect(nextDueAfterDone(card('Täglich', 'Jederzeit', '2027-02-28'), '2027-02-28', DEFAULTS)).toBe('2027-03-01');
    });
    it('verspätet erledigt: morgen ab Erledigung', () => {
      expect(nextDueAfterDone(card('Täglich', 'Morgens', '2026-11-28'), '2026-12-01', DEFAULTS)).toBe('2026-12-02');
    });
  });

  describe('Alle 2–3 Tage: doneDate + Intervall', () => {
    it('Standard 2 Tage', () => {
      expect(nextDueAfterDone(card('Alle 2–3 Tage', 'Jederzeit', '2026-12-01'), '2026-12-01', DEFAULTS)).toBe('2026-12-03');
    });
    it('Einstellung 3 Tage', () => {
      expect(
        nextDueAfterDone(card('Alle 2–3 Tage', 'Jederzeit', '2026-12-01'), '2026-12-01', { ...DEFAULTS, intervalDays: 3 }),
      ).toBe('2026-12-04');
    });
    it('Jahreswechsel', () => {
      expect(nextDueAfterDone(card('Alle 2–3 Tage', 'Abends', '2026-12-30'), '2026-12-30', DEFAULTS)).toBe('2027-01-01');
    });
    it('Schaltjahr', () => {
      expect(nextDueAfterDone(card('Alle 2–3 Tage', 'Abends', '2028-02-28'), '2028-02-28', DEFAULTS)).toBe('2028-03-01');
    });
    it('verspätet erledigt: gerechnet ab Erledigung', () => {
      expect(nextDueAfterDone(card('Alle 2–3 Tage', 'Abends', '2026-11-29'), '2026-12-01', DEFAULTS)).toBe('2026-12-03');
    });
  });

  describe('Wöchentlich (Fr): nächster Freitag nach dem Fach bzw. nach Erledigung', () => {
    const fr = (anchor: string) => card('Wöchentlich', 'Fr', anchor);
    it('am Fach erledigt', () => {
      expect(nextDueAfterDone(fr('2026-12-04'), '2026-12-04', DEFAULTS)).toBe('2026-12-11');
    });
    it('einen Tag zu spät (Sa) erledigt', () => {
      expect(nextDueAfterDone(fr('2026-12-04'), '2026-12-05', DEFAULTS)).toBe('2026-12-11');
    });
    it('vor dem Fach (Do) erledigt: nicht morgen schon wieder', () => {
      expect(nextDueAfterDone(fr('2026-12-04'), '2026-12-03', DEFAULTS)).toBe('2026-12-11');
    });
    it('mehr als eine Woche zu spät erledigt', () => {
      expect(nextDueAfterDone(fr('2026-12-04'), '2026-12-14', DEFAULTS)).toBe('2026-12-18');
    });
    it('Jahreswechsel', () => {
      expect(nextDueAfterDone(fr('2026-12-25'), '2026-12-25', DEFAULTS)).toBe('2027-01-01');
    });
  });

  describe('Alle 2 Wochen (Fr): 14-Tage-Raster ab Anker', () => {
    const fr = (anchor: string) => card('Alle 2 Wochen', 'Fr', anchor);
    it('am Fach erledigt', () => {
      expect(nextDueAfterDone(fr('2026-12-04'), '2026-12-04', DEFAULTS)).toBe('2026-12-18');
    });
    it('Samstag statt Freitag erledigt: bleibt im Raster', () => {
      expect(nextDueAfterDone(fr('2026-12-04'), '2026-12-05', DEFAULTS)).toBe('2026-12-18');
    });
    it('vor dem Fach erledigt', () => {
      expect(nextDueAfterDone(fr('2026-12-04'), '2026-12-03', DEFAULTS)).toBe('2026-12-18');
    });
    it('über das nächste Fach hinaus verspätet: übernächstes Rasterfach', () => {
      expect(nextDueAfterDone(fr('2026-12-04'), '2026-12-19', DEFAULTS)).toBe('2027-01-01');
    });
    it('Schaltjahr', () => {
      expect(nextDueAfterDone(fr('2028-02-25'), '2028-02-25', DEFAULTS)).toBe('2028-03-10');
    });
  });

  describe('Monatlich, Variante Tag 1/8/15/22 (Standard)', () => {
    it('Woche 1, Jahreswechsel', () => {
      expect(nextDueAfterDone(card('Monatlich', 'Woche 1', '2026-12-01'), '2026-12-01', DEFAULTS)).toBe('2027-01-01');
    });
    it('Woche 3, zwei Tage zu spät', () => {
      expect(nextDueAfterDone(card('Monatlich', 'Woche 3', '2026-12-15'), '2026-12-17', DEFAULTS)).toBe('2027-01-15');
    });
    it('Woche 2, vor dem Fach erledigt', () => {
      expect(nextDueAfterDone(card('Monatlich', 'Woche 2', '2026-12-08'), '2026-12-03', DEFAULTS)).toBe('2027-01-08');
    });
    it('Woche 4, einen Monat zu spät: nächstes Fach nach Erledigung', () => {
      expect(nextDueAfterDone(card('Monatlich', 'Woche 4', '2026-11-22'), '2026-12-20', DEFAULTS)).toBe('2026-12-22');
      expect(nextDueAfterDone(card('Monatlich', 'Woche 4', '2026-11-22'), '2026-12-23', DEFAULTS)).toBe('2027-01-22');
    });
    it('über Februar im Schaltjahr', () => {
      expect(nextDueAfterDone(card('Monatlich', 'Woche 4', '2028-01-22'), '2028-01-22', DEFAULTS)).toBe('2028-02-22');
    });
  });

  describe('Monatlich, Variante N-ter Montag', () => {
    it('Woche 1, Jahreswechsel', () => {
      expect(nextDueAfterDone(card('Monatlich', 'Woche 1', '2026-12-07'), '2026-12-07', NTH_MONDAY)).toBe('2027-01-04');
    });
    it('Woche 2', () => {
      expect(nextDueAfterDone(card('Monatlich', 'Woche 2', '2027-01-11'), '2027-01-12', NTH_MONDAY)).toBe('2027-02-08');
    });
    it('Woche 4 im Februar eines Schaltjahrs', () => {
      expect(nextDueAfterDone(card('Monatlich', 'Woche 4', '2028-01-24'), '2028-01-24', NTH_MONDAY)).toBe('2028-02-28');
    });
  });

  describe('Vierteljährlich / Halbjährlich / Jährlich: 1. des nächsten aufgeführten Monats', () => {
    const q = (anchor: string) => card('Vierteljährlich', 'Jan / Apr / Jul / Okt', anchor);
    it('vierteljährlich am Fach erledigt', () => {
      expect(nextDueAfterDone(q('2027-01-01'), '2027-01-01', DEFAULTS)).toBe('2027-04-01');
    });
    it('vierteljährlich verspätet', () => {
      expect(nextDueAfterDone(q('2027-01-01'), '2027-01-20', DEFAULTS)).toBe('2027-04-01');
    });
    it('vierteljährlich vor dem Fach erledigt: nicht dasselbe Fach erneut', () => {
      expect(nextDueAfterDone(q('2027-01-01'), '2026-12-28', DEFAULTS)).toBe('2027-04-01');
    });
    it('vierteljährlich über den Jahreswechsel', () => {
      expect(nextDueAfterDone(q('2026-10-01'), '2026-10-03', DEFAULTS)).toBe('2027-01-01');
    });
    it('halbjährlich über den Jahreswechsel', () => {
      expect(nextDueAfterDone(card('Halbjährlich', 'Mär / Sep', '2026-09-01'), '2026-09-05', DEFAULTS)).toBe('2027-03-01');
    });
    it('halbjährlich so spät erledigt, dass das nächste Fach schon vorbei ist', () => {
      expect(nextDueAfterDone(card('Halbjährlich', 'Mär / Sep', '2026-09-01'), '2027-03-02', DEFAULTS)).toBe('2027-09-01');
    });
    it('jährlich', () => {
      expect(nextDueAfterDone(card('Jährlich', 'März', '2027-03-01'), '2027-03-10', DEFAULTS)).toBe('2028-03-01');
    });
    it('jährlich im Februar, am 29.02. erledigt', () => {
      expect(nextDueAfterDone(card('Jährlich', 'Februar', '2028-02-01'), '2028-02-29', DEFAULTS)).toBe('2029-02-01');
    });
  });
});

// ---------------------------------------------------------------------------
describe('postpone (auf morgen, Anker bleibt)', () => {
  it('setzt nextDue auf morgen, zählt hoch, Anker unverändert', () => {
    const c = postpone(card('Wöchentlich', 'Fr', '2026-12-04'), '2026-12-04');
    expect(c).toMatchObject({ nextDue: '2026-12-05', anchor: '2026-12-04', postponedCount: 1 });
  });

  it('überfällige Karte: morgen ab heute, nicht ab altem Fach', () => {
    const c = postpone(card('Täglich', 'Morgens', '2026-11-28'), '2026-12-01');
    expect(c.nextDue).toBe('2026-12-02');
  });

  it('verändert die übergebene Karte nicht (rein)', () => {
    const original = card('Wöchentlich', 'Fr', '2026-12-04');
    postpone(original, '2026-12-04');
    expect(original).toMatchObject({ nextDue: '2026-12-04', postponedCount: 0 });
  });

  it('mehrfach verschoben, dann erledigt: Wöchentlich kehrt in den Rhythmus zurück', () => {
    let c = card('Wöchentlich', 'Fr', '2026-12-04');
    c = postpone(c, '2026-12-04');
    c = postpone(c, '2026-12-05');
    c = postpone(c, '2026-12-06');
    expect(c).toMatchObject({ nextDue: '2026-12-07', anchor: '2026-12-04', postponedCount: 3 });
    expect(nextDueAfterDone(c, '2026-12-07', DEFAULTS)).toBe('2026-12-11');
  });

  it('mehrfach verschoben, dann erledigt: Alle 2 Wochen bleibt im Raster', () => {
    let c = card('Alle 2 Wochen', 'Fr', '2026-12-04');
    c = postpone(c, '2026-12-04');
    c = postpone(c, '2026-12-05');
    c = postpone(c, '2026-12-06');
    expect(nextDueAfterDone(c, '2026-12-07', DEFAULTS)).toBe('2026-12-18');
  });

  it('Monatlich über das Monatsende verschoben: nächstes Fach nach dem Anker, nicht Folgemonat der Erledigung', () => {
    let c = card('Monatlich', 'Woche 4', '2026-11-22');
    for (const d of ['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01']) {
      c = postpone(c, d);
    }
    expect(c).toMatchObject({ nextDue: '2026-12-02', anchor: '2026-11-22', postponedCount: 10 });
    expect(nextDueAfterDone(c, '2026-12-02', DEFAULTS)).toBe('2026-12-22');
  });
});

// ---------------------------------------------------------------------------
describe('markDone', () => {
  it('setzt nextDue und Anker auf das neue Fach, lastDone, setzt postponedCount zurück', () => {
    const c = postpone(card('Wöchentlich', 'Fr', '2026-12-04'), '2026-12-04');
    const done = markDone(c, '2026-12-05', DEFAULTS);
    expect(done).toMatchObject({
      nextDue: '2026-12-11',
      anchor: '2026-12-11',
      lastDone: '2026-12-05',
      postponedCount: 0,
    });
  });

  it('behält alle anderen Felder', () => {
    const c = { ...card('Täglich', 'Morgens', '2026-12-01'), id: 'x', title: 'Spülmaschine' };
    expect(markDone(c, '2026-12-01', DEFAULTS)).toMatchObject({ id: 'x', title: 'Spülmaschine' });
  });
});

// ---------------------------------------------------------------------------
describe('overdueDays', () => {
  it('zählt Tage seit dem Fach', () => {
    expect(overdueDays({ nextDue: '2026-11-28' }, '2026-12-01')).toBe(3);
    expect(overdueDays({ nextDue: '2026-12-30' }, '2027-01-02')).toBe(3);
  });
  it('0 wenn heute oder in der Zukunft fällig', () => {
    expect(overdueDays({ nextDue: '2026-12-01' }, '2026-12-01')).toBe(0);
    expect(overdueDays({ nextDue: '2026-12-05' }, '2026-12-01')).toBe(0);
  });
});
