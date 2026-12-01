/**
 * Wischgeste mit Pointer Events (ohne Bibliothek).
 * Rechts = onRight, links = onLeft, kurzer Tap = onTap. Senkrechtes Wischen bleibt Scrollen
 * (CSS: touch-action: pan-y). Buttons innerhalb der Karte lösen keine Geste aus.
 */
import { prefersReducedMotion } from './ui';

export interface SwipeHandlers {
  onRight: () => void;
  onLeft: () => void;
  onTap: () => void;
}

const START = 10; // px bis eine Bewegung als Wischen bzw. Scrollen gilt

export function attachSwipe(wrapper: HTMLElement, card: HTMLElement, handlers: SwipeHandlers): void {
  let pointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let dx = 0;
  let state: 'idle' | 'pending' | 'dragging' | 'scrolling' = 'idle';

  const threshold = () => Math.min(120, card.offsetWidth * 0.35);

  const setOffset = (x: number) => {
    card.style.transform = x === 0 ? '' : `translateX(${x}px) rotate(${x / 40}deg)`;
    wrapper.dataset.dir = x > 0 ? 'right' : x < 0 ? 'left' : '';
    wrapper.style.setProperty('--progress', String(Math.min(1, Math.abs(x) / threshold())));
  };

  const reset = () => {
    card.classList.remove('dragging');
    setOffset(0);
    state = 'idle';
    pointerId = null;
  };

  card.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || pointerId !== null) return;
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    dx = 0;
    state = 'pending';
  });

  card.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointerId) return;
    const x = e.clientX - startX;
    const y = e.clientY - startY;
    if (state === 'pending') {
      if (Math.abs(x) > START && Math.abs(x) > Math.abs(y)) {
        state = 'dragging';
        card.setPointerCapture(e.pointerId);
        card.classList.add('dragging');
      } else if (Math.abs(y) > START) {
        state = 'scrolling';
      }
    }
    if (state === 'dragging') {
      dx = x;
      setOffset(dx);
    }
  });

  card.addEventListener('pointerup', (e) => {
    if (e.pointerId !== pointerId) return;
    if (state === 'pending') {
      reset();
      handlers.onTap();
      return;
    }
    if (state === 'dragging' && Math.abs(dx) >= threshold()) {
      const dir = dx > 0 ? 'right' : 'left';
      pointerId = null;
      state = 'idle';
      card.classList.remove('dragging');
      flyOut(wrapper, card, dir).then(dir === 'right' ? handlers.onRight : handlers.onLeft);
      return;
    }
    reset();
  });

  card.addEventListener('pointercancel', (e) => {
    if (e.pointerId === pointerId) reset();
  });
}

/** Karte hinausfliegen lassen (auch für die Buttons). */
export function flyOut(wrapper: HTMLElement, card: HTMLElement, dir: 'left' | 'right'): Promise<void> {
  wrapper.dataset.dir = dir;
  wrapper.style.setProperty('--progress', '1');
  if (prefersReducedMotion()) return Promise.resolve();
  return new Promise((resolve) => {
    card.classList.add('flying');
    const x = (dir === 'right' ? 1 : -1) * (wrapper.offsetWidth * 1.2);
    card.style.transform = `translateX(${x}px) rotate(${x / 40}deg)`;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    card.addEventListener('transitionend', finish, { once: true });
    setTimeout(finish, 300); // falls transitionend ausbleibt
  });
}
