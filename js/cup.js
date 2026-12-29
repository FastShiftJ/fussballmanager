'use strict';
/* Pokal: 54 Vereine, sechs Runden, ein Spiel pro Paarung. Bei Gleichstand Verlängerung und Elfmeterschießen.
   G.cup = { r: laufende Runde, days: vor welchem Ligaspieltag gespielt wird, cur: Paarungen, bye: Freilose, old: fertige Runden, win }
   Eine Paarung ist [Heim, Gast, Tore, Tore, 'Elfmeter' oder '', n.V.?]. Vereine tieferer Ligen haben Heimrecht. */

const CUPNAME = 'Flutlicht-Pokal', CUPR = ['1. Runde', '2. Runde', 'Achtelfinale', 'Viertelfinale', 'Halbfinale', 'Finale'];
const CUPD = [3, 8, 13, 19, 25, 31], CUPP = [50e3, 100e3, 220e3, 500e3, 1.2e6, 3.5e6], CUPSTADIUM = 'Pokalstadion Drei Linden';

function makeCup(days = CUPD) {
  const all = G.clubs.slice().sort((a, b) => a.lg - b.lg || b.rep - a.rep).map(c => c.id);
  G.cup = { r: 0, days, cur: drawCup(all.slice(10)), bye: all.slice(0, 10), old: [], win: null };
}
function drawCup(ids) {
  const t = shuffle(ids.slice()), o = [];
  for (let i = 0; i < t.length; i += 2) { const [a, b] = [t[i], t[i + 1]], swap = ids.length > 2 && G.clubs[b].lg > G.clubs[a].lg; o.push([...(swap ? [b, a] : [a, b]), -1, -1, '', 0]); }
  return o;
}
const cupDue = () => !!G.cup && !G.phaseEnd && G.cup.cur.length > 0 && G.md < WEEKS && G.md >= G.cup.days[G.cup.r];
/* Eigener Spieltag nur, wenn ein Mensch mitspielt. Sonst läuft die Runde neben dem nächsten Ligaspieltag mit. */
const byMan = c => human(c) || !!G.humans && G.humans.some(h => h.c === c);      // Mitspieler kennen die anderen Trainer nur aus G.humans
const cupDay = () => cupDue() && G.cup.cur.some(f => byMan(f[0]) || byMan(f[1]));
const cupFix = c => G.cup && G.cup.cur.find(f => f[0] === c || f[1] === c) || null;
const cupWinner = f => f[2] < 0 ? -1 : f[2] !== f[3] ? f[f[2] > f[3] ? 0 : 1] : (([a, b]) => f[+a > +b ? 0 : 1])(f[4].split(':'));
const cupAlive = c => !!G.cup && (G.cup.win === c || !!cupFix(c) || G.cup.bye.includes(c));
/* Wie weit kam ein Verein? Zahl der überstandenen Runden (Freilos zählt), 6 = Sieger */
function cupReached(c) { if (!G.cup) return 0; if (G.cup.win === c) return 6; let n = 0; for (const d of G.cup.old) { const f = d.find(q => q[0] === c || q[1] === c); if (f && cupWinner(f) !== c) return n; n++; } return n; }
const cupText = f => `${f[2]}:${f[3]}${f[4] ? ` (${f[4]} i. E.)` : f[5] ? ' n. V.' : ''}`;
/* Nächstes Spiel eines Vereins: { cup, f }. f ist null, wenn heute nur Mitspieler im Pokal antreten. */
const nextFix = (c = G.me) => cupDay() ? { cup: true, f: cupFix(c) } : { cup: false, f: fixtureOf(c, G.md) };
const cupPlace = f => G.cup && G.cup.r === 5 ? CUPSTADIUM : G.clubs[f[0]].st;

/* Verbucht eine fertig gespielte Runde und lost die nächste aus. all: [{ m, f, cup }] */
function bookCup(all) {
  const C = G.cup, r = C.r;
  for (const o of all) { applyMatch(o.m, o.f, true); o.f[4] = o.m.so || ''; o.f[5] = o.m.half > 2 ? 1 : 0; for (const c of o.f.slice(0, 2)) for (const p of squad(c)) p.fit = clamp(p.fit + 11 + p.a[PHY] * .08, 20, 100); }
  const win = C.cur.map(cupWinner); C.old.push(C.cur);
  if (r === 5) { C.win = win[0]; C.cur = []; const f = C.old[5][0]; each(() => news('pokal', `${G.clubs[C.win].n} gewinnt den ${CUPNAME}: ${cupText(f)} im Finale gegen ${G.clubs[f[0] === C.win ? f[1] : f[0]].n}.`)); return; }
  C.r++; C.cur = drawCup([...C.bye, ...win]); C.bye = [];
  each(() => { const f = cupFix(G.me); if (f) { const h = f[0] === G.me; news('pokal', `Auslosung ${CUPR[C.r]}: ${C.r === 5 ? 'im Finale' : h ? 'zu Hause' : 'auswärts'} gegen ${G.clubs[f[h ? 1 : 0]].n} (${G.clubs[f[h ? 1 : 0]].lg + 1}. Liga).`); } });
}
/* Pokaltag mit menschlicher Beteiligung. Liefert je Trainer { pts, bal, conf, cup, won } oder null, wer nicht dabei war. */
function playCup(all) {
  const r = G.cup.r, pre = each(() => { const f = cupFix(G.me); return f && { f, home: f[0] === G.me, att: r < 5 && f[0] === G.me ? attendance(f) : 0, bal: G.fin.bal, conf: G.board.conf }; });
  bookCup(all);
  const res = each(i => {
    if (!pre[i]) return null; const { f, home, att, bal, conf: c0 } = pre[i], opp = G.clubs[f[home ? 1 : 0]], won = cupWinner(f) === G.me, up = opp.lg < my().lg, x = f[home ? 2 : 3], y = f[home ? 3 : 2];
    G.lastRes = { h: f[0], a: f[1], x: f[2], y: f[3], d: G.md, att, cup: CUPR[r], t: cupText(f) };
    if (home && att) book('Eintrittskarten', att * G.fin.price); if (won) { book('Pokal', CUPP[r]); conf(r === 5 ? 18 : 1.5 + (up ? 2.5 : 0)); my().fans = Math.round(my().fans * (r === 5 ? 1.08 : 1.006)); } else conf(opp.lg > my().lg ? -4 : -.5);
    news('pokal', `${CUPR[r]}: ${G.clubs[f[0]].n} ${cupText(f)} ${G.clubs[f[1]].n}. ${won ? r === 5 ? 'Der Pokal gehört euch!' : `Weiter! Prämie ${eur(CUPP[r])}.` : 'Damit ist der Pokal für diese Saison vorbei.'}`);
    if (G.ch) chCheck(); return { pts: x > y ? 3 : x === y ? 1 : 0, bal: G.fin.bal - bal, conf: G.board.conf - c0, cup: r, won };
  });
  each(() => { pressWeek(true); cleanLineup(); }); return res;
}
