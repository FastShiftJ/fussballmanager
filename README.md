# Fußballmanager

Browserspiel von Fast-Shift_J Studios. Allein mit drei Spielständen oder mit bis zu vier Trainern in einer gemeinsamen Welt.

## Was drin ist

- Drei Ligen mit je 18 Vereinen, Auf- und Abstieg, Transfers, Training, Finanzen und Stadionausbau
- Flutlicht-Pokal über alle drei Ligen mit Verlängerung und Elfmeterschießen
- Halbzeitansprache und Entscheidungen am Spielfeldrand (abschaltbar unter Team → Taktik)
- Pressekonferenzen, die auf Laune, Vorstand und Fans wirken
- Erfolge, freischaltbare Rasenmuster, Bälle und Torjubel, dazu sechs Herausforderungen (nur im Einzelspiel)

Tasten im Spiel: Leertaste Pause (nur allein), `+` und `-` Tempo, `1` bis `5` Reiter.

## Zusammen spielen

1. Einer wählt auf der Startseite „Mehrspieler“ und erstellt einen Raum.
2. Er verschickt den Link (`https://<spiel>/?room=CODE`). Wer ihn öffnet, ist sofort im Raum.
3. Jeder wählt einen Verein, der Gastgeber startet die Liga.
4. Jeder plant für sich. Haben alle „Bereit“ gedrückt, laufen alle Spiele gleichzeitig.

- Der Browser des Gastgebers rechnet die Liga. Geht er, endet sie für alle.
- Geht ein Mitspieler, übernimmt der Computer. Mit demselben Namen und Code bekommt er seinen Verein zurück.
- Eine gemeinsame Liga wird nicht gespeichert.
- Während eines laufenden Spiels trennt ein Tabwechsel nach 20 Sekunden, in der Lobby und beim Planen nicht.

## Veröffentlichen

Cloudflare Workers mit den Dateien aus `dist/`. Der Name in `wrangler.jsonc` ist `fussballmanager`.

```bash
npm install
```

```bash
npm run build
```

```bash
npx wrangler deploy
```

Auf GitHub Pages und anderen reinen Dateiservern läuft nur das Einzelspiel, weil dort der Worker fehlt.

## Tests

`npm test` prüft Regeln und Abgleich ohne Browser. `npm run check` prüft den Worker.

Für die Browsertests einmal Playwright holen (`npm install --no-save playwright`, dann `npx playwright install chromium`), in einem zweiten Fenster `npm run dev` starten und dann einen Teil aufrufen, zum Beispiel:

```bash
node tests/browser.mjs vier
```

Teile: `ws`, `http`, `poll`, `stumm`, `vier`, `tab`, `handy`, `pokal`. `npm run dev` baut nur beim Start; nach Änderungen `npm run build` ausführen.

## Aufbau

| Datei | Aufgabe |
| --- | --- |
| `js/data.js`, `js/engine.js`, `js/world.js` | Daten, Spielberechnung, Vereine und Saison |
| `js/cup.js`, `js/moments.js`, `js/press.js`, `js/goals.js` | Pokal, Szenen im Spiel, Presse, Erfolge und Herausforderungen |
| `js/commands.js` | alle Entscheidungen eines Trainers, geprüft; allein direkt, im Mehrspieler beim Gastgeber |
| `js/matchview.js`, `js/ui.js` | Spielfeld und Oberfläche |
| `js/net/relaySocket.js`, `js/net/room.js`, `worker/index.ts` | Verbindung und Vermittler, unverändert aus „Letzte Zone“ |
| `js/net/party.js` | Lobby, Beitritt, Weggang |
| `js/net/hostSession.js`, `js/net/remoteSession.js` | Liga beim Gastgeber und beim Mitspieler |
| `js/net/liveView.js`, `js/net/codec.js` | laufendes Spiel mit Zeitpuffer, Nachrichtenformat |

Bei Änderungen am Nachrichtenformat `PROTOCOL` in `js/net/codec.js` erhöhen.
