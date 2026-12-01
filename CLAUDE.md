# Index-Card-Organizer – Projektbeschreibung für Claude Code

## Ziel
Eine mobile App (installierbare PWA), die mir täglich meine Haushalts-Aufgabenkarten nach der
Index-Card-Methode zeigt. Jede Karte liegt in einem "Fach" (einem Fälligkeitsdatum). Ich sehe die
Karten von heute, und mit einem Wisch bzw. Tap
- **erledigt** → die Karte wandert in ihr nächstes reguläres Fach (je nach Häufigkeit),
- **verschoben** → die Karte wandert auf morgen.

## Harte Anforderung: Datenschutz (local-first)
- Aufgaben und Erledigungs-Historie verlassen **niemals** das Gerät. Kein Backend, kein Analytics,
  keine CDN-Fonts, keine externen Requests zur Laufzeit. Alles wird gebundelt ausgeliefert.
- Daten liegen in **IndexedDB** auf dem Handy. Beim Start `navigator.storage.persist()` anfragen.
- Das Repo enthält nur Code. `data/` steht in `.gitignore`; echte Aufgaben werden nie committet.
  Für Tests und die Demo gibt es `sample-tasks.csv` mit 5 erfundenen Aufgaben.
- Aufgaben kommen per **Datei-Import in der App** (CSV oder JSON, über den Dateiauswahl-Dialog
  bzw. das Teilen-Menü) ins Gerät, nicht per Netzwerk.
- **Backup:** Button „Export“ erzeugt eine JSON-Datei mit Karten und Historie (Download/Teilen-Menü),
  „Import Backup“ stellt sie wieder her. Erinnerung an ein Backup, wenn das letzte älter als 14 Tage ist.
- Eine Content-Security-Policy mit `connect-src 'self'` verhindert versehentliche Requests nach außen.

## Tech-Stack
- Vite + TypeScript, kein schweres Framework (vanilla oder Preact, Bundle klein halten)
- `vite-plugin-pwa` (Service Worker, Manifest, offlinefähig nach dem ersten Laden)
- Dexie.js für IndexedDB
- Papa Parse für den CSV-Import
- Vitest für Unit-Tests der Planungslogik (Pflicht, siehe unten)
- Gesten: Pointer Events selbst implementiert (kein Hammer.js), dazu immer sichtbare Buttons als
  Alternative zum Wischen (Bedienungshilfe)

## Eingabeformat (CSV-Export aus meiner Tabelle „Aufgabenkarten“)
Spalten: `Aufgabe, Häufigkeit, Wann, Minuten, Bereich, Verwenden?, Notizen`
- Nur Zeilen mit `Verwenden? = TRUE` importieren (die anderen als inaktiv speichern,
  in den Einstellungen ein- und ausschaltbar).
- `Häufigkeit` ∈ `Täglich | Alle 2–3 Tage | Wöchentlich | Alle 2 Wochen | Monatlich |
  Vierteljährlich | Halbjährlich | Jährlich` (Achtung: Gedankenstrich „–“ in „Alle 2–3 Tage“).
- `Wann` je nach Häufigkeit:
  - Täglich / Alle 2–3 Tage: Tageszeit `Morgens | Abends | Jederzeit | Morgens & abends`
  - Wöchentlich / Alle 2 Wochen: Wochentag `Mo | Di | Mi | Do | Fr | Sa | So`
  - Monatlich: `Woche 1 | Woche 2 | Woche 3 | Woche 4`
  - Vierteljährlich / Halbjährlich: Monatsliste, z. B. `Jan / Apr / Jul / Okt`, `Mär / Sep`
  - Jährlich: ausgeschriebener Monat, z. B. `Januar`, `März`
- Unbekannte Werte nicht stillschweigend übergehen: Beim Import eine Liste der Problemzeilen zeigen.
- Import ist **idempotent**: Abgleich über den Aufgabennamen. Ein erneuter Import aktualisiert die
  Stammdaten, behält aber `nextDue` und Historie bei.
- `Verwenden?` gilt nur für neue Karten. Danach hat der Aktiv-Schalter in der App Vorrang; ein erneuter
  Import ändert ihn nicht.
- Neue aktive Karten, die alle heute fällig wären, werden auf die nächsten 7 Tage verteilt (nach Minuten
  ausgeglichen, höchstens bis zum Tag vor dem nächsten regulären Fach). Dabei ändert sich nur `nextDue`,
  der `anchor` bleibt beim regulären Fach (`src/spread.ts`).

## Datenmodell
```ts
Card { id, title, frequency, when, minutes, area, notes, active,
       nextDue: ISODate, anchor: ISODate, postponedCount: number, lastDone?: ISODate,
       morningDone?: ISODate }
LogEntry { id, cardId, date: ISODate, action: 'done' | 'postponed' | 'skipped' }
```
- `nextDue`: an welchem Tag die Karte angezeigt wird. Verschieben und Drag & Drop ändern nur dieses Feld.
- `anchor`: das reguläre Fach laut Rhythmus. Bleibt beim Verschieben bzw. Drag & Drop unverändert;
  beim Erledigen werden `nextDue` und `anchor` auf das neue Fach gesetzt.
- `morningDone`: bei „Morgens & abends“ der Tag, an dem der Morgen-Teil erledigt wurde. Die Karte steht
  zuerst bei Morgens, danach bei Abends; erst das zweite Erledigen plant sie weiter.

## Planungslogik (als reine Funktionen in `src/schedule.ts`, vollständig getestet)
`initialDue(card, today)` und `nextDueAfterDone(card, doneDate)`:
- **Allgemeine Regel für feste Termine** (Wöchentlich bis Jährlich): Das nächste Fach ist das erste
  reguläre Fach, das **nach dem späteren** von `anchor` und doneDate liegt. Eine früh erledigte Karte
  taucht so nicht im selben Fach wieder auf, eine stark verspätete nicht sofort wieder überfällig.
  Wo unten „nach doneDate“ steht, ist diese Regel gemeint.
- `initialDue`: erstes reguläres Fach ab heute (heute eingeschlossen).
- **Täglich:** morgen.
- **Alle 2–3 Tage:** doneDate + 2 Tage (in den Einstellungen auf 3 umstellbar).
- **Wöchentlich (Wochentag X):** nächster Tag X **nach** doneDate.
- **Alle 2 Wochen (Wochentag X):** Tag X in 14 Tagen bezogen auf das reguläre Fach (Anker), nicht auf
  den Tag der Erledigung. Wer eine Karte am Samstag statt am Freitag erledigt, bleibt im 14-Tage-Raster.
- **Monatlich (Woche N):** Fach = Montag der N-ten Kalenderwoche des Folgemonats
  (alternativ Tag 1/8/15/22; Variante als Einstellung, Standard: Tag 1/8/15/22).
- **Vierteljährlich / Halbjährlich / Jährlich:** der 1. des nächsten aufgeführten Monats nach doneDate.
- **Verschieben:** nextDue = morgen, `postponedCount++`. Der **Anker bleibt erhalten**: Nach dem Erledigen
  richtet sich das nächste Fach wieder nach dem regulären Rhythmus und nicht nach dem verschobenen Datum.
- Überfällige Karten (nextDue < heute) erscheinen heute oben mit dem Hinweis „überfällig seit N Tagen“.
- Tests decken ab: Monatswechsel, Jahreswechsel, Schaltjahr, Erledigen vor oder nach dem Fach,
  mehrfaches Verschieben, alle Häufigkeiten. Zeitzone: lokale Kalendertage (keine UTC-Mitternachts-Bugs,
  Datumswerte als `YYYY-MM-DD` behandeln).

## Bildschirme
1. **Heute** (Startseite): Kartenstapel, gruppiert nach `Morgens → Jederzeit → Abends`, darüber
   die überfälligen Karten. Jede Karte zeigt Titel, Minuten und Bereich, Notizen ausklappbar.
   Kopfzeile: „7 Karten · ca. 65 Min“. Wischen nach rechts = erledigt (grün), nach links =
   morgen (gelb), Tap = Details. Undo-Leiste („Rückgängig“) 5 Sekunden lang nach jeder Aktion.
2. **Woche:** 7 Spalten bzw. Fächer mit der Anzahl der Karten und den Minuten, zum Vorausplanen.
   Karten per Drag & Drop auf einen anderen Tag legen (überschreibt nextDue einmalig).
3. **Alle Karten:** filtern nach Bereich und Häufigkeit, aktiv/inaktiv schalten, nextDue manuell setzen.
4. **Einstellungen:** Import CSV, Export/Import Backup, Optionen der Planungslogik, Datum des letzten Backups.

## Design
Mobile-first, für eine Hand bedienbar, große Touch-Ziele (≥ 44 px), Dark Mode über
`prefers-color-scheme`. Karten optisch wie echte Karteikarten (leicht linierter Hintergrund),
Farbe nach Häufigkeit (Täglich blau, Wöchentlich grün, Alle 2 Wochen petrol, Monatlich gelb,
Vierteljährlich orange, Halbjährlich lila, Jährlich rot). Deutsche Oberfläche.


## Zielgerät und Deployment
- Zielgerät: **iPhone 15** (iOS Safari), installiert über „Zum Home-Bildschirm“. Nur so bleiben die
  Daten dauerhaft (Safari kann Website-Daten nach 7 Tagen ohne Besuch löschen); die App weist darauf hin.
- iOS: kein Web Share Target (Import nur über Dateiauswahl), `apple-touch-icon.png`, Safe Areas beachten.
- Deployment: GitHub Pages über `.github/workflows/deploy.yml` bei Push auf `main`. `base: './'`
  (relative Pfade). Actions an Commit-Hashes gebunden, Node-Version aus `.nvmrc`.

## Arbeitsweise für Claude Code
- In kleinen Schritten mit Commits nach jedem Meilenstein:
  1) Gerüst + PWA, 2) `schedule.ts` + Tests, 3) Import + Dexie, 4) Heute-Ansicht + Gesten,
  5) Export/Backup, 6) Woche + Alle Karten, 7) Deployment.
- Vor Schritt 4 die Planungslogik mit `npm test` grün haben.
- Keine Abhängigkeit hinzufügen, die zur Laufzeit Netzwerkzugriffe macht.
- Abhängigkeiten: exakte Versionen (`.npmrc`: `save-exact`), keine Version jünger als 7 Tage
  (`npm install --before=<Datum>`), Installationsskripte aus (`ignore-scripts=true`). Ausnahmen nur
  begründet und geprüft (z. B. Sicherheitsfix `cross-spawn@7.1.0` per `overrides`). Vor jeder neuen
  Abhängigkeit Name, Herausgeber, Alter und Herkunftsnachweis prüfen und nachfragen.
- Lokale Notizen liegen in `docs/` (steht in `.gitignore`, wird nicht veröffentlicht).
