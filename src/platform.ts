/** Erkennung von iPhone/iPad und installierter App (Home-Bildschirm). */

export function isIOS(): boolean {
  const ua = navigator.userAgent;
  // iPadOS meldet sich als Mac, hat aber einen Touchscreen
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Auf iOS in Safari (nicht installiert) kann Safari Daten nach 7 Tagen ohne Besuch löschen. */
export function needsIOSInstall(): boolean {
  return isIOS() && !isStandalone();
}

export const IOS_INSTALL_TEXT =
  'Auf dem iPhone in Safari: Teilen-Symbol □↑ → „Zum Home-Bildschirm“. ' +
  'Nur dann bleiben die Karten dauerhaft gespeichert – in Safari selbst können sie nach 7 Tagen ohne Besuch gelöscht werden.';
