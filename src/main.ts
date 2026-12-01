import './style.css';

async function requestPersistentStorage(): Promise<void> {
  if (navigator.storage?.persist) {
    try {
      await navigator.storage.persist();
    } catch {
      // Browser verweigert – Daten bleiben trotzdem lokal, nur ohne Garantie gegen Räumung.
    }
  }
}

void requestPersistentStorage();

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <h1>Karteikarten</h1>
  <p>Gerüst steht. Die Heute-Ansicht folgt in Meilenstein 4.</p>
`;
