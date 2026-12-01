/**
 * Einstellungen: Aufgaben importieren, Planungs-Optionen.
 * Alle Texte aus Dateien werden per textContent gesetzt (kein innerHTML mit Fremddaten).
 */
import { backupAgeText, isBackupJson } from './backup';
import { canShareFiles, exportBackupFile, handleIncomingFile, type IncomingResult } from './backupUi';
import { cardCounts, getLastBackup, getSettings, saveSettings, type ImportResult } from './db';
import { IOS_INSTALL_TEXT, isIOS, needsIOSInstall } from './platform';
import { todayISO, type ScheduleSettings } from './schedule';
import { el, plural } from './ui';

function renderImportResult(result: ImportResult, target: HTMLElement): void {
  const summary = el(
    'p',
    { className: 'result-summary' },
    `${result.added} neu · ${result.updated} aktualisiert · ${result.unchanged} unverändert`,
  );
  target.replaceChildren(summary);

  if (result.notInFile > 0) {
    target.append(
      el(
        'p',
        { className: 'hint' },
        `${plural(result.notInFile, 'Karte ist', 'Karten sind')} in der App, aber nicht in der Datei. Sie bleiben erhalten.`,
      ),
    );
  }

  if (result.problems.length > 0) {
    target.append(
      el(
        'h3',
        { className: 'problems-title' },
        `${plural(result.problems.length, 'Problem', 'Probleme')} – diese Zeilen wurden nicht importiert:`,
      ),
      el(
        'ul',
        { className: 'problems' },
        ...result.problems.map((p) =>
          el(
            'li',
            {},
            el('strong', {}, p.line > 0 ? `Zeile ${p.line}` : 'Datei'),
            p.title ? ` · ${p.title}` : '',
            el('br'),
            p.message,
          ),
        ),
      ),
    );
  }
}

async function renderCounts(target: HTMLElement): Promise<void> {
  const { active, inactive } = await cardCounts();
  target.textContent =
    active + inactive === 0
      ? 'Noch keine Karten. Importiere eine CSV- oder JSON-Datei.'
      : `${plural(active, 'aktive Karte', 'aktive Karten')} · ${inactive} inaktiv`;
}

async function renderStorageStatus(target: HTMLElement): Promise<void> {
  const persisted = (await navigator.storage?.persisted?.()) ?? false;
  target.textContent = persisted
    ? 'Speicher ist dauerhaft: Der Browser löscht die Daten nicht von selbst.'
    : 'Speicher ist nicht dauerhaft: Der Browser könnte die Daten bei Platzmangel löschen. Regelmäßig ein Backup machen.';
}

function renderIncoming(outcome: IncomingResult, target: HTMLElement): void {
  switch (outcome.kind) {
    case 'tasks':
      renderImportResult(outcome.result, target);
      break;
    case 'restored':
      target.replaceChildren(
        el(
          'p',
          { className: 'result-summary' },
          `Backup wiederhergestellt: ${plural(outcome.cards, 'Karte', 'Karten')}, ${plural(outcome.log, 'Historien-Eintrag', 'Historien-Einträge')}.`,
        ),
      );
      break;
    case 'cancelled':
      target.textContent = 'Wiederherstellung abgebrochen. Es wurde nichts geändert.';
      break;
    case 'error':
      target.replaceChildren(el('p', { className: 'problems-title' }, outcome.message), el('p', { className: 'hint' }, 'Es wurde nichts geändert.'));
      break;
  }
}

/** Datei-Eingabe mit Button-Beschriftung (das Input selbst ist versteckt). */
function filePicker(id: string, label: string, accept: string, primary: boolean, onFile: (file: File) => void) {
  const input = el('input', { type: 'file', accept, className: 'visually-hidden', id });
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = ''; // dieselbe Datei erneut wählbar
    if (file) onFile(file);
  });
  return [input, el('label', { className: `button ${primary ? 'primary' : 'secondary'}`, htmlFor: id }, label)];
}

export interface IncomingFile {
  name: string;
  text: string;
}

/**
 * Bildschirm „Einstellungen“. `incoming` ist eine Datei aus dem Teilen-Menü, die direkt
 * verarbeitet wird.
 */
export async function renderSettings(root: HTMLElement, incoming?: IncomingFile): Promise<void> {
  const counts = el('p', { className: 'counts' });
  const result = el('div', { className: 'import-result', role: 'status' });
  const backupResult = el('div', { className: 'import-result', role: 'status' });
  const storage = el('p', { className: 'hint' });
  const backupAge = el('p', { className: 'counts' });

  const refresh = async () => {
    await renderCounts(counts);
    backupAge.textContent = backupAgeText(await getLastBackup(), todayISO());
  };

  const handleFile = async (name: string, text: string, target: HTMLElement) => {
    target.textContent = 'Lese Datei …';
    try {
      renderIncoming(await handleIncomingFile(name, text), target);
    } catch (e) {
      renderIncoming({ kind: 'error', message: `Das hat nicht geklappt: ${(e as Error).message}` }, target);
    }
    await refresh();
  };

  const [importInput, importButton] = filePicker(
    'import-file',
    'Aufgaben importieren (CSV/JSON)',
    '.csv,.json,text/csv,application/json,text/plain',
    true,
    async (file) => handleFile(file.name, await file.text(), result),
  );
  const [restoreInput, restoreButton] = filePicker(
    'restore-file',
    'Backup wiederherstellen',
    '.json,application/json',
    false,
    async (file) => handleFile(file.name, await file.text(), backupResult),
  );

  const exportWith = async (mode: 'share' | 'download') => {
    try {
      if (await exportBackupFile(mode)) {
        backupResult.textContent = mode === 'share' ? 'Backup weitergegeben.' : 'Backup heruntergeladen.';
      }
    } catch (e) {
      backupResult.textContent = `Export fehlgeschlagen: ${(e as Error).message}`;
    }
    await refresh();
  };
  const exportButtons = canShareFiles()
    ? [
        el('button', { type: 'button', className: 'button primary', onclick: () => exportWith('share') }, 'Backup exportieren (Teilen)'),
        el('button', { type: 'button', className: 'button secondary', onclick: () => exportWith('download') }, 'Als Datei herunterladen'),
      ]
    : [el('button', { type: 'button', className: 'button primary', onclick: () => exportWith('download') }, 'Backup exportieren')];

  // Planungs-Optionen
  const settings = await getSettings();
  const save = async (patch: Partial<ScheduleSettings>) => saveSettings({ ...(await getSettings()), ...patch });

  const intervalSelect = el(
    'select',
    { id: 'interval' },
    el('option', { value: '2', textContent: 'alle 2 Tage' }),
    el('option', { value: '3', textContent: 'alle 3 Tage' }),
  );
  intervalSelect.value = String(settings.intervalDays);
  intervalSelect.addEventListener('change', () => save({ intervalDays: Number(intervalSelect.value) as 2 | 3 }));

  const monthlySelect = el(
    'select',
    { id: 'monthly' },
    el('option', { value: 'fixedDays', textContent: 'festes Datum: am 1., 8., 15. bzw. 22.' }),
    el('option', { value: 'nthMonday', textContent: 'Montag: am 1., 2., 3. bzw. 4. Montag' }),
  );
  monthlySelect.value = settings.monthlyMode;
  monthlySelect.addEventListener('change', () =>
    save({ monthlyMode: monthlySelect.value as ScheduleSettings['monthlyMode'] }),
  );

  root.replaceChildren(
    el('h1', {}, 'Einstellungen'),
    el(
      'section',
      { id: 'aufgaben' },
      el('h2', {}, 'Aufgaben'),
      counts,
      importInput,
      importButton,
      el(
        'p',
        { className: 'hint' },
        'Die Datei wird nur auf diesem Gerät gelesen. Erneutes Importieren aktualisiert Häufigkeit, Wann, Minuten, Bereich und Notizen. Fälligkeiten, Historie und der Aktiv-Schalter aus der App bleiben erhalten; „Verwenden?“ gilt nur für neue Karten. Neue Karten, die alle heute fällig wären, werden auf die nächsten 7 Tage verteilt.',
      ),
      result,
    ),
    el(
      'section',
      { id: 'backup' },
      el('h2', {}, 'Backup'),
      backupAge,
      el('div', { className: 'button-stack' }, ...exportButtons, restoreInput, restoreButton),
      el(
        'p',
        { className: 'hint' },
        'Das Backup enthält alle Karten, die Historie und die Einstellungen. Speichere es z. B. in deinen Dateien oder schicke es dir selbst. Beim Wiederherstellen werden die Daten auf diesem Gerät ersetzt.',
      ),
      backupResult,
    ),
    el(
      'section',
      {},
      el('h2', {}, 'Planung'),
      el('label', { className: 'field', htmlFor: 'interval' }, '„Alle 2–3 Tage“ bedeutet', intervalSelect),
      el('label', { className: 'field', htmlFor: 'monthly' }, 'Monatliche Karten (Woche 1–4) sind fällig', monthlySelect),
      el('p', { className: 'hint' }, 'Änderungen gelten ab dem nächsten Erledigen einer Karte.'),
    ),
    el(
      'section',
      {},
      el('h2', {}, 'Speicher'),
      storage,
      needsIOSInstall() && el('p', { className: 'problems-title' }, IOS_INSTALL_TEXT),
      isIOS() && el('p', { className: 'hint' }, 'Hinweis: Auf dem iPhone erscheint die App nicht im Teilen-Menü anderer Apps. Dateien bitte über die Buttons oben importieren – sie lassen sich direkt aus „Dateien“, iCloud Drive oder Mail-Anhängen auswählen.'),
    ),
  );

  await Promise.all([refresh(), renderStorageStatus(storage)]);

  if (incoming) {
    const target = isBackupJson(incoming.text) ? backupResult : result;
    target.scrollIntoView({ block: 'center' });
    await handleFile(incoming.name, incoming.text, target);
  }
}
