'use strict';
/* Entscheidungen während des Spiels: Halbzeitansprache und Szenen am Spielfeldrand.
   Gerechnet wird hier und in der Engine, allein auf dem eigenen Gerät, im Mehrspieler beim Gastgeber.
   Eine Szene steht in side.ask = { n, k, mn, t, x, p, o: [[Knopf, Erklärung], …] } und verfällt, wenn niemand antwortet. */

const MO_MAX = 1.03, MO_MIN = .965;           // Spielraum des Mannschaftsfaktors; der Heimvorteil macht zusammen etwa 2,8 % aus
const TALKS = {
  ruhig: ['Ruhig erklären', 'Kleiner, sicherer Schub. Alle schnaufen durch.'],
  feuer: ['Anfeuern', 'Stark, wenn ihr hinten liegt oder es unentschieden steht. Kann übermotiviert machen.'],
  laut: ['Laut werden', 'Rüttelt bei Rückstand wach oder geht nach hinten los. Drückt immer auf die Laune.'],
  lob: ['Loben', 'Beflügelt bei Führung. Bei Rückstand wirkt es, als wäre dir alles egal.'],
};
const boost = (s, d) => { s.mo = clamp(s.mo + d, MO_MIN, MO_MAX); };
const moodAll = (s, d) => { for (const m of s.on) m.p.mor = clamp(m.p.mor + d, 5, 99); };

function halftimeTalk(m, s, k) {
  if (s.talked || !Object.hasOwn(TALKS, k) || m.half !== 2 || m.clock > 2820) return null; s.talked = k;
  const d = s.g - m.s[1 - s.i].g, r = Math.random(); let t;
  if (k === 'ruhig') { boost(s, .007); for (const q of s.on) q.fit = Math.min(100, q.fit + 3); t = 'Die Spieler hören zu, trinken und nicken. Sie wissen, was zu tun ist.'; }
  else if (k === 'feuer') { if (d > 0) { boost(s, .004); t = 'Die Mannschaft klatscht sich ab. Viel mehr ging bei Führung nicht.'; } else if (r < .7) { boost(s, .02); t = 'Das sitzt! Die Spieler stürmen aus der Kabine.'; } else { boost(s, -.004); s.tac.hard = clamp(s.tac.hard + 12, 0, 100); t = 'Zu viel des Guten: Die Mannschaft ist übermotiviert und geht hart rein.'; } }
  else if (k === 'laut') { moodAll(s, -3); if (d < 0 && r < .66) { boost(s, .028); t = 'Stille. Dann stehen alle auf. Das hat gewirkt.'; } else { boost(s, -.016); t = d < 0 ? 'Einige schauen zu Boden. Der Ausbruch verunsichert sie.' : 'Fragende Gesichter: So schlecht war das doch gar nicht?'; } }
  else if (d > 0) { boost(s, .014); moodAll(s, 2); t = 'Breites Grinsen in der Kabine. Alle wollen genau so weitermachen.'; }
  else { boost(s, d < 0 ? -.012 : .005); t = d < 0 ? 'Lob bei Rückstand? Die Führungsspieler schütteln den Kopf.' : 'Ein paar Schultern gehen hoch, mehr nicht.'; }
  m.refresh(); return t;
}

/* Sucht für eine Seite eine passende Szene. Höchstens zwei je Spiel, mit Abstand. */
function findMoment(m, s) {
  if (m.st !== 'open' || m.half > 4 || s.ask) return; const mn = m.minute(), o = m.s[1 - s.i], d = s.g - o.g;
  if (s.asks >= 2 || mn < s.askAt || mn < 12 || (m.half === 1 && mn > 42)) return;
  const seen = k => s.did.includes(k), P = q => q.p.ln, late = m.half === 2, can = s.subs > 0 && s.bench.some(b => !b.inj);
  const put = (k, t, x, op, q) => { s.did.push(k); s.asks++; s.askAt = mn + 18; s.ask = { n: ++m.askN, k, mn, t, x, p: q ? q.id : 0, o: op }; };
  if (!seen('gelb') && can && mn > 25) { const q = s.on.find(q => q.yel === 1 && q.pos !== 'TW' && POSGROUP[q.pos] !== 'an'); if (q && Math.random() < .03) return put('gelb', `${P(q)} spielt mit Gelb`, 'Der Schiedsrichter hat ihn im Blick. Beim nächsten Foul droht Gelb-Rot.', [['Auswechseln', 'Sicher, kostet aber einen Wechsel.'], ['Zur Ruhe ermahnen', 'Er geht vorsichtiger in Zweikämpfe.'], ['Nichts ändern', 'Volle Kraft, volles Risiko.']], q); }
  if (!seen('knie') && can && mn > 20) { const q = s.on.find(q => q.fit < 71 && q.pos !== 'TW' && !q.inj); if (q && Math.random() < .0022) return put('knie', `${P(q)} fasst sich an den Oberschenkel`, 'Er signalisiert, dass er weitermachen will. Die Betreuer sind unsicher.', [['Auswechseln', 'Kein Risiko.'], ['Weiterspielen lassen', 'Etwa jedes dritte Mal reißt dabei etwas. Wenn nicht, dankt er es dir.']], q); }
  if (late && !seen('talent') && s.subs > 0 && mn > 58 && d >= 2) { const q = s.bench.find(b => b.p.age <= 19 && !b.inj && b.p.pos !== 'TW'); if (q && Math.random() < .08) return put('talent', `Die Kurve ruft nach ${P(q)}`, `Ihr führt klar, und der ${q.p.age}-Jährige läuft sich warm.`, [['Einwechseln', 'Er wächst an der Chance.'], ['Nicht heute', 'Das Ergebnis geht vor.']], q); }
  if (late && !seen('front') && mn > 68 && d < 0 && d > -3 && Math.random() < .06) return put('front', 'Die Zeit läuft euch davon', `Noch ${Math.max(1, (m.half > 2 ? 120 : 90) - mn)} Minuten, ihr liegt ${s.g}:${o.g} hinten.`, [['Alles nach vorn', 'Mehr Chancen für euch und für Konter.'], ['Lange Bälle in den Strafraum', 'Weniger schön, dafür direkt.'], ['Geduldig bleiben', 'Das Spiel weiter kontrollieren.']]);
  if (late && !seen('halten') && mn > 72 && d === 1 && Math.random() < .06) return put('halten', 'Knappe Führung', `Noch ${Math.max(1, (m.half > 2 ? 120 : 90) - mn)} Minuten. Die Bank wird unruhig.`, [['Hinten zumachen', 'Tief stehen und Konter fahren.'], ['Zeit von der Uhr nehmen', 'Weniger Spielzeit, vielleicht eine Gelbe Karte.'], ['Auf das zweite Tor gehen', 'Angriff ist die beste Verteidigung.']]);
  if (late && !seen('platt') && mn > 60 && Math.random() < .012) { const n = s.on.filter(q => q.fit < 60).length; if (n >= 4) return put('platt', `${n} Spieler sind am Ende`, 'Die Beine werden schwer, die Wege länger.', [['Tempo herausnehmen', 'Kräfte sparen, weniger Druck.'], ['Noch einmal alles geben', 'Kurzer Schub, danach wird es zäh.']]); }
}
/* Elfmeter: Wer tritt an? */
function askPenalty(m, s) {
  if (!s.human || !s.mom) return; const l = s.on.filter(q => q.pos !== 'TW').sort((a, b) => b.e[SHO] - a.e[SHO]).slice(0, 3); if (l.length < 2) return;
  s.ask = { n: ++m.askN, k: 'elfer', mn: m.minute(), t: 'Elfmeter für euch!', x: 'Wer tritt an?', p: 0, ids: l.map(q => q.id), o: l.map(q => [q.p.ln, `Abschluss ${Math.round(q.p.a[SHO])}, ${q.p.mor > 74 ? 'voller Selbstvertrauen' : q.p.mor < 42 ? 'wirkt nervös' : 'ruhig'}${q.g ? `, heute ${q.g} ${q.g > 1 ? 'Tore' : 'Tor'}` : ''}`]) };
}
/* Führt die gewählte Antwort aus und liefert, was daraus wird. */
function decide(m, s, n, i) {
  const a = s.ask; if (!a || a.n !== n || !Number.isInteger(i) || i < 0 || i >= a.o.length) return null; s.ask = null;
  const T = s.tac, set = o => { for (const k in o) T[k] = clamp(o[k], 0, 100); }, q = s.on.find(x => x.id === a.p), out = () => { const b = q && m.bestSub(s, q); return b && m.sub(s, q, b) ? `${b.p.ln} kommt für ${q.p.ln}.` : 'Der Wechsel war nicht mehr möglich.'; };
  if (a.k === 'elfer') { const p = s.on.find(x => x.id === a.ids[i]); if (!p) return null; s.taker = p; return `${p.p.ln} legt sich den Ball zurecht.`; }
  if (a.k === 'gelb') { if (!i) return out(); if (i === 1 && q) { q.calm = 1; m.refresh(); return `${q.p.ln} hebt die Hand: verstanden.`; } return 'Weiter wie bisher.'; }
  if (a.k === 'knie') { if (!i) return out(); if (!q) return null; if (Math.random() < .33) { q.fit = Math.max(20, q.fit - 6); m.hurtNow(q, 'Muskelfaserriss', rint(3, 6)); return `Das ging schief: ${q.p.ln} sinkt zu Boden.`; } q.p.mor = clamp(q.p.mor + 6, 5, 99); m.refresh(); return `${q.p.ln} beißt sich durch und ist stolz.`; }
  if (a.k === 'talent') { const b = s.bench.find(x => x.id === a.p); if (i || !b) { if (b) b.p.mor = clamp(b.p.mor - 3, 5, 99); return 'Die Kurve murrt ein wenig, dann singt sie weiter.'; } const w = s.on.filter(x => x.pos !== 'TW').sort((x, y) => fam(b.p.pos, y.pos) - fam(b.p.pos, x.pos) || x.fit - y.fit)[0]; if (!w || !m.sub(s, w, b)) return null; b.p.mor = clamp(b.p.mor + 10, 5, 99); b.p.pot = Math.min(97, b.p.pot + .3); return `Riesenjubel: ${b.p.ln} darf ran!`; }
  if (a.k === 'front') { if (!i) { set({ ment: 95, press: 78, line: 76, tempo: 78 }); boost(s, .006); return 'Alle Mann nach vorn!'; } if (i === 1) { set({ ment: Math.max(T.ment, 72), len: 90, tempo: 70, wid: 70 }); return 'Ab jetzt fliegen die Bälle.'; } set({ tempo: T.tempo - 8 }); boost(s, .007); return 'Ruhig bleiben, die Lücke kommt.'; }
  if (a.k === 'halten') { if (!i) { set({ ment: 14, line: 24, press: 30, len: 68 }); return 'Die Mannschaft zieht sich zurück.'; } if (i === 1) { s.slow = 1; if (Math.random() < .35) { const c = pick(s.on.filter(x => !x.yel)); if (c) { c.yel = 1; s.st.ye++; m.note('yellow', s, c); return `Der Schiedsrichter hat genug gesehen: Gelb für ${c.p.ln}.`; } } return 'Jeder Einwurf dauert jetzt etwas länger.'; } set({ ment: Math.max(T.ment, 70), press: Math.max(T.press, 62) }); boost(s, .004); return 'Ihr bleibt vorn drauf.'; }
  if (a.k === 'platt') { if (!i) { set({ tempo: T.tempo - 22, press: T.press - 25 }); return 'Die Mannschaft lässt den Ball laufen.'; } boost(s, .014); for (const x of s.on) x.fit = Math.max(20, x.fit - 5); return 'Ein letzter Ruck geht durch die Mannschaft.'; }
  return null;
}
