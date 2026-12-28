// Lädt die normalen Spielskripte so, dass die Netzmodule sie wie im Browser als Globale sehen.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
vm.runInThisContext(['data.js', 'engine.js', 'world.js', 'cup.js', 'moments.js', 'press.js', 'goals.js', 'commands.js'].map((f) => read(f).replace("'use strict';", '')).join('\n') + '\nconst SPEEDS = [.5, 1, 2, 3, 5, 9, 18];');

/** Führt Code in der Welt dieses Prozesses aus, zum Beispiel ev('G.md'). */
export const ev = (code) => vm.runInThisContext(code);

let bad = 0;
export function check(ok, text) {
  console.log(`${ok ? 'ok    ' : 'FEHLER'} ${text}`);
  if (!ok) { bad++; process.exitCode = 1; }
  return ok;
}
export const summary = () => console.log(bad ? `${bad} Prüfungen fehlgeschlagen` : 'Alle Prüfungen bestanden.');

/** Ersatz für die Spielfeldansicht. */
export const pitch = () => ({ t: 0, seg: null, play(s) { this.seg = s; this.t = 0; } });
