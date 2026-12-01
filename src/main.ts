import './style.css';
import { renderSettings } from './settingsView';
import { takeSharedFile } from './shareTarget';
import { renderCards } from './cardsView';
import { renderToday } from './todayView';
import { renderWeek } from './weekView';
import { hideUndo } from './undoBar';
import { el } from './ui';

async function requestPersistentStorage(): Promise<void> {
  if (navigator.storage?.persist) {
    try {
      await navigator.storage.persist();
    } catch {
      // Browser verweigert – Daten bleiben trotzdem lokal, nur ohne Garantie gegen Räumung.
    }
  }
}

interface Route {
  hash: string;
  label: string;
  icon: string;
  render: (root: HTMLElement) => Promise<void>;
}

const ROUTES: Route[] = [
  { hash: '#/heute', label: 'Heute', icon: '▤', render: renderToday },
  { hash: '#/woche', label: 'Woche', icon: '▦', render: renderWeek },
  { hash: '#/karten', label: 'Karten', icon: '☰', render: renderCards },
  { hash: '#/einstellungen', label: 'Einstellungen', icon: '⚙', render: renderSettings },
];

const app = document.querySelector<HTMLDivElement>('#app')!;
const main = el('main', { id: 'view' });
const navLinks = ROUTES.map((r) =>
  el('a', { href: r.hash, className: 'nav-link' }, el('span', { className: 'nav-icon', ariaHidden: 'true' }, r.icon), r.label),
);
app.replaceChildren(main, el('nav', { className: 'tabbar', ariaLabel: 'Bereiche' }, ...navLinks));

function currentRoute(): Route {
  return ROUTES.find((r) => r.hash === location.hash) ?? ROUTES[0];
}

async function show(): Promise<void> {
  // Datei aus dem Teilen-Menü: abholen, dann in den Einstellungen verarbeiten
  if (location.hash === '#/teilen') {
    history.replaceState(null, '', '#/einstellungen');
    const shared = await takeSharedFile();
    markCurrent(ROUTES.find((r) => r.hash === '#/einstellungen')!);
    await renderSettings(main, shared ?? undefined);
    return;
  }
  const route = currentRoute();
  hideUndo(); // Rückgängig gilt nur in der Ansicht, in der die Aktion passiert ist
  markCurrent(route);
  await route.render(main);
}

function markCurrent(route: Route): void {
  navLinks.forEach((link, i) => {
    if (ROUTES[i] === route) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

window.addEventListener('hashchange', () => void show());

// Nach Mitternacht oder nach längerer Pause wieder mit dem aktuellen Tag anzeigen.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && currentRoute().hash === '#/heute') void show();
});

void requestPersistentStorage().then(show);
