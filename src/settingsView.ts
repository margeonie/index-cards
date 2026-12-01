/**
 * Einstellungen: Aufgaben importieren, Planungs-Optionen.
 * Alle Texte aus Dateien werden per textContent gesetzt (kein innerHTML mit Fremddaten).
 */
import { applyImport, cardCounts, getSettings, saveSettings, type ImportResult } from './db';
import { parseTasksFile } from './importTasks';
import { todayISO, type ScheduleSettings } from './schedule';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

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

export async function renderSettings(root: HTMLElement): Promise<void> {
  const counts = el('p', { className: 'counts' });
  const result = el('div', { className: 'import-result', role: 'status' });
  const storage = el('p', { className: 'hint' });

  const fileInput = el('input', {
    type: 'file',
    accept: '.csv,.json,text/csv,application/json,text/plain',
    className: 'visually-hidden',
    id: 'import-file',
  });
  const importButton = el('label', { className: 'button primary', htmlFor: 'import-file' }, 'Aufgaben importieren (CSV/JSON)');

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = ''; // dieselbe Datei erneut wählbar
    if (!file) return;
    result.textContent = 'Importiere …';
    try {
      const parsed = parseTasksFile(file.name, await file.text());
      renderImportResult(await applyImport(parsed, todayISO()), result);
    } catch (e) {
      result.textContent = `Import fehlgeschlagen: ${(e as Error).message}`;
    }
    await renderCounts(counts);
  });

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
      {},
      el('h2', {}, 'Aufgaben'),
      counts,
      importButton,
      fileInput,
      el(
        'p',
        { className: 'hint' },
        'Die Datei wird nur auf diesem Gerät gelesen. Erneutes Importieren aktualisiert Häufigkeit, Wann, Minuten, Bereich und Notizen. Fälligkeiten, Historie und der Aktiv-Schalter aus der App bleiben erhalten; „Verwenden?“ gilt nur für neue Karten. Neue Karten, die alle heute fällig wären, werden auf die nächsten 7 Tage verteilt.',
      ),
      result,
    ),
    el(
      'section',
      {},
      el('h2', {}, 'Planung'),
      el('label', { className: 'field', htmlFor: 'interval' }, '„Alle 2–3 Tage“ bedeutet', intervalSelect),
      el('label', { className: 'field', htmlFor: 'monthly' }, 'Monatliche Karten (Woche 1–4) sind fällig', monthlySelect),
      el('p', { className: 'hint' }, 'Änderungen gelten ab dem nächsten Erledigen einer Karte.'),
    ),
    el('section', {}, el('h2', {}, 'Speicher'), storage),
  );

  await Promise.all([renderCounts(counts), renderStorageStatus(storage)]);
}
