/**
 * Rückgängig-Leiste, 5 Sekunden nach jeder Aktion (gemeinsam für alle Ansichten).
 */
import { undoAction, type UndoToken } from './actions';
import { el, formatShort } from './ui';

const UNDO_MS = 5000;

let state: { token: UndoToken; timer: number } | null = null;
let bar: HTMLElement | null = null;

export function undoMessage(token: UndoToken): string {
  const title = `„${token.before.title}“`;
  switch (token.kind) {
    case 'done':
      return `${title} erledigt · wieder am ${formatShort(token.after.nextDue)}`;
    case 'morning':
      return `${title}: morgens erledigt, abends noch einmal`;
    case 'postponed':
      return `${title} auf morgen verschoben`;
    case 'moved':
      return `${title} liegt jetzt am ${formatShort(token.after.nextDue)}`;
    case 'activated':
      return `${title} ist aktiv · fällig am ${formatShort(token.after.nextDue)}`;
    case 'deactivated':
      return `${title} ist inaktiv`;
  }
}

export function hideUndo(): void {
  if (state) clearTimeout(state.timer);
  state = null;
  if (bar) bar.hidden = true;
}

/** Zeigt die Leiste; „Rückgängig“ stellt die Karte wieder her und ruft `rerender` auf. */
export function showUndo(token: UndoToken, rerender: () => Promise<void>): void {
  if (!bar) {
    bar = el('div', { className: 'undo-bar', role: 'status', hidden: true });
    document.body.append(bar);
  }
  hideUndo();
  const button = el('button', { className: 'undo-button', type: 'button' }, 'Rückgängig');
  button.addEventListener('click', async () => {
    const current = state?.token;
    hideUndo();
    if (current) {
      await undoAction(current);
      await rerender();
    }
  });
  bar.replaceChildren(el('span', { className: 'undo-text' }, undoMessage(token)), button);
  bar.hidden = false;
  state = { token, timer: window.setTimeout(hideUndo, UNDO_MS) };
}
