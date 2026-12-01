import './style.css';
import { renderSettings } from './settingsView';

async function requestPersistentStorage(): Promise<void> {
  if (navigator.storage?.persist) {
    try {
      await navigator.storage.persist();
    } catch {
      // Browser verweigert – Daten bleiben trotzdem lokal, nur ohne Garantie gegen Räumung.
    }
  }
}

const app = document.querySelector<HTMLDivElement>('#app')!;

// Bis zur Heute-Ansicht (Meilenstein 4) ist Einstellungen/Import der Startbildschirm.
void requestPersistentStorage().then(() => renderSettings(app));
