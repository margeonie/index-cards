/**
 * Browser-Seite von Backup und Datei-Import: Teilen/Herunterladen, Wiederherstellen,
 * und die gemeinsame Behandlung von Dateien (Dateiauswahl oder Teilen-Menü).
 */
import { backupFileName, isBackupJson, parseBackup } from './backup';
import { applyImport, db, exportBackup, restoreBackup, setLastBackup, type ImportResult } from './db';
import { parseTasksFile } from './importTasks';
import { todayISO } from './schedule';
import { formatShort, plural } from './ui';

async function backupFile(): Promise<File> {
  const backup = await exportBackup(new Date());
  const json = JSON.stringify(backup, null, 2);
  return new File([json], backupFileName(todayISO()), { type: 'application/json' });
}

/** Kann das Gerät Dateien über das Teilen-Menü weitergeben (v. a. Handys)? */
export function canShareFiles(): boolean {
  try {
    const probe = new File(['{}'], 'probe.json', { type: 'application/json' });
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Erstellt das Backup und gibt es weiter. `true`, wenn es weitergegeben wurde
 * (beim Teilen-Menü: nicht abgebrochen). Dann wird das Backup-Datum gespeichert.
 */
export async function exportBackupFile(mode: 'share' | 'download'): Promise<boolean> {
  const file = await backupFile();
  if (mode === 'share') {
    try {
      await navigator.share({ files: [file], title: 'Karteikarten-Backup' });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
      throw e;
    }
  } else {
    download(file);
  }
  await setLastBackup(todayISO());
  return true;
}

export type IncomingResult =
  | { kind: 'tasks'; result: ImportResult }
  | { kind: 'restored'; cards: number; log: number }
  | { kind: 'cancelled' }
  | { kind: 'error'; message: string };

/**
 * Verarbeitet eine Datei: Backups dieser App werden (nach Rückfrage) wiederhergestellt,
 * alles andere als Aufgabenliste (CSV/JSON) importiert.
 */
export async function handleIncomingFile(name: string, text: string): Promise<IncomingResult> {
  if (isBackupJson(text)) {
    const parsed = parseBackup(text);
    if ('error' in parsed) return { kind: 'error', message: parsed.error };
    const { backup } = parsed;
    const current = await db.cards.count();
    const ok = confirm(
      `Backup vom ${formatShort(todayISO(new Date(backup.exportedAt)))} wiederherstellen?\n\n` +
        `Es enthält ${plural(backup.cards.length, 'Karte', 'Karten')} und ` +
        `${plural(backup.log.length, 'Historien-Eintrag', 'Historien-Einträge')}.\n` +
        (current > 0 ? `Die ${plural(current, 'Karte', 'Karten')} auf diesem Gerät werden dabei ersetzt.` : ''),
    );
    if (!ok) return { kind: 'cancelled' };
    await restoreBackup(backup);
    return { kind: 'restored', cards: backup.cards.length, log: backup.log.length };
  }
  return { kind: 'tasks', result: await applyImport(parseTasksFile(name, text), todayISO()) };
}
