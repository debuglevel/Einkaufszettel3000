# Einkaufszettel – Prototyp

## Ausprobieren
1. Repository auf GitHub anlegen. Unter **Settings → Pages → Source** "GitHub Actions" wählen.
2. Dieses Projekt auf den Branch `main` pushen. Die Adresse steht danach im Workflow-Lauf unter "Actions".

        git init -b main
        git add .
        git commit -m "Einkaufszettel-Prototyp"
        git remote add origin git@github.com:<benutzer>/<repo>.git
        git push -u origin main

Danach:

1. Die Adresse am PC öffnen und auf "Gerät koppeln" klicken.
2. Den QR-Code mit dem Handy scannen; in Chrome über das Menü "App installieren" wählen.
3. Auf beiden Geräten muss die Statuszeile "Verbunden" zeigen.

## Supermarkt-Test
PC zu Hause: App geöffnet lassen, Ruhezustand ausschalten.
- "Verbunden" (ohne den Zusatz "TURN-Relay"): Es geht ohne TURN.
- "Direkte Verbindung fehlgeschlagen": TURN-Server unten in der App eintragen (auf BEIDEN Geräten).
- Nur "Warte auf das andere Gerät": PC-App offen? "Neu verbinden" drücken; Relay-Zahl prüfen.

## Entwickeln
    npm install
    npm run dev
    npm test
    npm run build

## Grenzen des Prototyps
- Abgleich nur, wenn beide Geräte die App gleichzeitig offen haben.
- Bei jeder Verbindung wird die ganze Liste übertragen; gelöschte Einträge bleiben als Markierung erhalten.
- Wer den Kopplungslink hat, hat Zugriff. Er lässt sich derzeit nur durch Löschen der Websitedaten wechseln.
- Vermittlung läuft über öffentliche Nostr-Relays.
