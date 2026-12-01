/**
 * Drag & Drop mit Pointer Events (ohne Bibliothek), für die Wochenansicht.
 *
 * - Maus/Stift: Ziehen beginnt nach 5 px Bewegung.
 * - Touch: Ziehen beginnt nach 350 ms Gedrückthalten (vorher normales Scrollen).
 * Ziele sind Elemente mit `data-drop-date`. Während des Ziehens scrollt die Seite am Rand mit.
 */

export interface DragOptions {
  /** Wird mit dem Datum des Ziels aufgerufen, wenn auf einem anderen Tag losgelassen wird. */
  onDrop: (date: string) => void;
  /** Datum, auf dem die Karte gerade liegt (dort ablegen = nichts tun). */
  currentDate: string;
}

const LONG_PRESS_MS = 350;
const MOVE_TOLERANCE = 8;
const EDGE = 70; // px vom Rand, ab dem mitgescrollt wird

let activeDrag = false;
// Während des Ziehens auf Touch-Geräten das Scrollen der Seite unterdrücken
document.addEventListener('touchmove', (e) => {
  if (activeDrag) e.preventDefault();
}, { passive: false });

export function attachDrag(item: HTMLElement, options: DragOptions): void {
  let pointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let timer: number | undefined;
  let ghost: HTMLElement | null = null;
  let target: HTMLElement | null = null;
  let lastY = 0;
  let scrollFrame = 0;
  let dragging = false;

  const dropTargetAt = (x: number, y: number): HTMLElement | null =>
    (document.elementFromPoint(x, y)?.closest('[data-drop-date]') as HTMLElement | null) ?? null;

  const setTarget = (next: HTMLElement | null) => {
    if (next === target) return;
    target?.classList.remove('drop-target');
    target = next;
    if (target && target.dataset.dropDate !== options.currentDate) target.classList.add('drop-target');
  };

  const autoScroll = () => {
    if (!dragging) return;
    const h = window.innerHeight;
    const speed = lastY < EDGE ? -12 : lastY > h - EDGE - 64 ? 12 : 0; // 64 = Navigationsleiste
    if (speed) window.scrollBy(0, speed);
    scrollFrame = requestAnimationFrame(autoScroll);
  };

  const begin = (x: number, y: number) => {
    dragging = true;
    activeDrag = true;
    item.setPointerCapture(pointerId!);
    item.classList.add('drag-source');
    const rect = item.getBoundingClientRect();
    ghost = item.cloneNode(true) as HTMLElement;
    ghost.classList.add('drag-ghost');
    ghost.style.width = `${rect.width}px`;
    document.body.append(ghost);
    move(x, y);
    navigator.vibrate?.(15);
    scrollFrame = requestAnimationFrame(autoScroll);
  };

  const move = (x: number, y: number) => {
    lastY = y;
    if (ghost) ghost.style.transform = `translate(${x - 24}px, ${y - 20}px) rotate(-2deg)`;
    setTarget(dropTargetAt(x, y));
  };

  const end = (drop: boolean) => {
    clearTimeout(timer);
    cancelAnimationFrame(scrollFrame);
    const date = target?.dataset.dropDate;
    setTarget(null);
    ghost?.remove();
    ghost = null;
    item.classList.remove('drag-source', 'pressing');
    const wasDragging = dragging;
    dragging = false;
    activeDrag = false;
    pointerId = null;
    if (wasDragging) {
      // Den Klick, den der Browser nach dem Loslassen auslöst, nicht als Tap werten
      item.dataset.justDragged = '1';
      setTimeout(() => delete item.dataset.justDragged, 50);
    }
    if (drop && wasDragging && date && date !== options.currentDate) options.onDrop(date);
  };

  item.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || pointerId !== null) return;
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    if (e.pointerType === 'touch') {
      item.classList.add('pressing');
      timer = window.setTimeout(() => begin(startX, startY), LONG_PRESS_MS);
    }
  });

  item.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointerId) return;
    if (dragging) {
      move(e.clientX, e.clientY);
      return;
    }
    const moved = Math.hypot(e.clientX - startX, e.clientY - startY);
    if (e.pointerType === 'touch') {
      if (moved > MOVE_TOLERANCE) end(false); // Finger bewegt sich vor dem Halten: Scrollen
    } else if (moved > 5) {
      begin(e.clientX, e.clientY);
    }
  });

  item.addEventListener('pointerup', (e) => {
    if (e.pointerId === pointerId) end(true);
  });
  item.addEventListener('pointercancel', (e) => {
    if (e.pointerId === pointerId) end(false);
  });
  // Langes Drücken soll kein Kontextmenü öffnen
  item.addEventListener('contextmenu', (e) => e.preventDefault());
  // Nach einem Drag keinen Klick auslösen
  item.addEventListener('click', (e) => {
    if (item.dataset.justDragged) {
      e.stopPropagation();
      e.preventDefault();
      delete item.dataset.justDragged;
    }
  }, true);
}
