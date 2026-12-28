// Regeln ohne Oberfläche: Pokal, Verlängerung, Elfmeterschießen, Szenen, Presse, Herausforderungen, alte Spielstände, Ausgewogenheit.
// Aufruf: node tests/rules.mjs [saison|elfer|ziele|alt]; ohne Angabe alles nacheinander
import { check, ev, summary } from './load.mjs';

const N = 2, part = process.argv[2], on = (k) => !part || part === k;
globalThis.check = check;
const run = (code) => ev(`(() => { ${code} })()`);

run(`newWorld('Test', 23); globalThis.T = { ko: 0, et: 0, so: 0, asks: {}, days: [], press: {}, n: 0, cupDays: 0 };
  globalThis.playOne = () => {
    if (G.press.q) { T.press[G.press.q.k] = (T.press[G.press.q.k] || 0) + 1; const r = runCmd('press', [rint(0, 2)]); if (r.err || !G.press.res) throw new Error('Presse'); }
    if (G.fin.spo.length) chooseSponsor(0); autoLineup();
    const own = dayFixtures(true), oth = dayFixtures(false), cup = cupDay(), md = G.md; if (own.length !== 1 || own[0].cup !== cup) throw new Error('eigenes Spiel');
    if (cup) T.cupDays++;
    const m = own[0].m = matchFor(own[0].f, own[0].cup), S = m.s.find(s => s.id === G.me); let talk = 0;
    while (!m.over) { m.step(); if (m.half === 2 && !talk) { talk = 1; if (!halftimeTalk(m, S, pick(Object.keys(TALKS)))) throw new Error('Ansprache'); } if (S.ask) { const a = S.ask; T.asks[a.k] = (T.asks[a.k] || 0) + 1; if (decide(m, S, a.n + 1, 0) !== null || decide(m, S, a.n, 9) !== null) throw new Error('falsche Antwort'); decide(m, S, a.n, rint(0, a.o.length - 1)); } if (S.on.length > 11 || S.on.some(q => !Number.isFinite(q.x + q.fit))) throw new Error('Aufstellung'); }
    oth.forEach(o => { o.m = matchFor(o.f, o.cup).finish(); if (!o.m.over) throw new Error('endlos'); });
    for (const o of [...own, ...oth]) if (o.cup) { T.ko++; if (o.m.half > 2) T.et++; if (o.m.so) T.so++; if (!o.m.so && o.m.s[0].g === o.m.s[1].g) throw new Error('Pokal ohne Sieger'); if (o.m.so) { const [a, b] = o.m.so.split(':'); if (a === b) throw new Error('Elfmeter unentschieden'); } }
    const [r] = playDay([...own, ...oth]); T.n++; if (G.md !== md + (cup ? 0 : 1)) throw new Error('Kalender'); dayFacts(m, S.i, r); return r;
  };`);
if (on('saison')) for (let s = 0; s < N; s++) {
  run(`let n = 0; while (!G.phaseEnd && n++ < 60) { playOne(); if (G.sacked && !G.phaseEnd) runCmd('job', [G.jobs[0]]); } if (!G.phaseEnd) throw new Error('Saison endet nicht'); T.old = G.cup.old.map(r => r.length); T.win = G.cup.win; T.avg = sum(G.fx.flat(2), f => f[2] + f[3]) / 918;`);
  check(run('return T.old.join() ') === '22,16,8,4,2,1' && run('return T.win >= 0 && G.end.cupWin === T.win'), `Saison ${s + 1}: alle Pokalrunden gespielt, Sieger ${run('return G.clubs[T.win].n')} (${run('return G.clubs[T.win].lg + 1')}. Liga)`);
  check(run('return T.avg > 2.2 && T.avg < 3.6'), `Tore je Ligaspiel ${run('return T.avg.toFixed(2)')}`);
  run('if (G.sacked) takeJob(G.jobs[0]); else newSeason();');
  check(run('return G.cup.r === 0 && G.cup.cur.length === 22 && G.press.q === null && !G.phaseEnd'), 'Neue Saison mit neuem Pokal');
}
if (on('saison')) console.log(run('return JSON.stringify(T)'));

if (on('elfer')) {
// Elfmeterschießen: jedes endet nach den Regeln, der Bessere gewinnt öfter
run(`globalThis.P = { n: 0, bad: 0, len: [], strong: 0 }; const a = G.lg[0][0], b = G.lg[2][0];
  for (let i = 0; i < 400; i++) { const m = new Match(sideOf(a), sideOf(b), true); m.half = 4; m.clock = 7600; m.st = 'open'; m.give(m.s[0].on[5], m.s[0]); m.finish(); const [x, y] = m.pens, [p, q] = [sum(x), sum(y)], d = Math.abs(x.length - y.length); if (p === q || d > 1 || (x.length > 5 && d) || m.so !== p + ':' + q) P.bad++; P.len.push(x.length + y.length); if (p > q) P.strong++; }`);
check(run('return P.bad') === 0, 'Elfmeterschießen endet immer richtig');
check(run('return P.strong') > 200, `Erstligist gewinnt ${run('return Math.round(P.strong / 4)')} % der Elfmeterschießen gegen Drittligisten, ${run('return (sum(P.len) / 400).toFixed(1)')} Schüsse im Schnitt`);

// Kein Freibrief: Selbst die beste Ansprache hebt eine Mannschaft nur leicht
run(`globalThis.B = [0, 0]; const [a, b] = G.lg[1].slice().sort((x, y) => teamStr(x, 1) - teamStr(y, 1)).slice(8, 10); for (let k = 0; k < 2; k++) for (let i = 0; i < 500; i++) { const m = new Match(sideOf(a), sideOf(b)); m.s[0].mo = k ? MO_MAX : 1; m.refresh(); m.finish(); const [x, y] = m.s.map(s => s.g); B[k] += x > y ? 3 : x === y ? 1 : 0; }`);
check(run('return B[1] > B[0] && B[1] - B[0] < 400'), `Voller Schub bringt ${run('return ((B[1] - B[0]) / 500).toFixed(2)')} Punkte je Spiel`);
}

// Herausforderungen
if (on('ziele')) for (const k of run('return Object.keys(CHALL)')) {
  run(`newWorld('Test', CHALL['${k}'].lg * 18 + 4); startChallenge('${k}'); let n = 0; while (!G.ch.st && n++ < 300) { if (G.phaseEnd) { if (G.sacked) break; newSeason(); } else playOne(); if (G.sacked && !G.phaseEnd) { chSeason({}); break; } }`);
  check(run('return G.ch.st !== 0 && G.ch.s >= 0 && G.ch.s <= 3'), `Herausforderung ${k}: Ausgang ${run('return G.ch.st')}, ${run('return G.ch.s')} Sterne, Saison ${run('return G.season')}`);
}
run(`newWorld('Test', 22); startChallenge('minus');`);
check(run('return table(1).at(-1).p === -12 && table(1).at(-1).id === 22'), 'Punktabzug steht in der Tabelle');

// Alte Spielstände ohne die neuen Felder
if (on('alt')) for (const md of [0, 2, 12, 24, 30]) {
  run(`newWorld('Alt', 23); while (G.md < ${md}) { playOne(); if (G.sacked) G.sacked = false; G.board.conf = 60; } delete G.cup; delete G.press; if (G.lastRes) delete G.lastRes.t; upgradeSave(); let n = 0; while (!G.phaseEnd && n++ < 60) { G.board.conf = Math.max(50, G.board.conf); playOne(); }`);
  check(run(`return G.phaseEnd && (${md} > 24 ? G.cup === null && G.end.cupWin === null : G.cup.win >= 0)`), `Alter Spielstand von Tag ${md + 1} läuft bis zum Saisonende`);
  run('newSeason()'); check(run('return !!G.cup'), 'danach mit Pokal');
}
// Erfolge: Profil verträgt kaputte Daten
check(run(`const p = cleanProfile({ a: { sieg: 1, quatsch: 1 }, n: { press: 'x' }, ch: { minus: 99 }, look: { ball: 7 } }); return Object.keys(p.a).join() === 'sieg' && p.n.press === 0 && p.ch.minus === 3 && p.look.ball === 3 && lookOf(p, 'ball') === 0`), 'Profil wird geprüft');
summary();
