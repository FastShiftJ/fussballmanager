'use strict';
/* Herausforderungen (Teil eines Spielstands, G.ch) und Erfolge mit Freischaltungen (Teil des Profils in diesem Browser).
   Beides gibt es nur allein: Im Mehrspieler wird nichts gespeichert. */

/* lg: Startliga, n: Saisons, stars(E): wie viele Sterne der Saisonabschluss E wert ist, now(): Sterne, die schon vor Saisonende sicher sind */
const CHALL = {
  minus: { t: 'Zwölf Punkte Rückstand', x: 'Zweite Liga, und die Saison beginnt mit minus zwölf Punkten. Rette den Verein.', lg: 1, n: 1, g: ['Klassenerhalt', 'Platz 11 oder besser', 'Platz 6 oder besser'],
    init() { G.ded = { [G.me]: 12 }; G.board.goals[0] = { k: 'rank', v: 15, t: LTGT[15], w: 3 }; }, stars: E => E.rank <= 6 ? 3 : E.rank <= 11 ? 2 : E.rank <= 15 ? 1 : 0 },
  jugend: { t: 'Jugend forscht', x: 'Dritte Liga mit einer Mannschaft aus 17- bis 20-Jährigen. Verpflichten darfst du nur Spieler bis 22.', lg: 2, n: 3, g: ['Aufstieg in Saison 3', 'Aufstieg in Saison 2', 'Aufstieg in Saison 1'],
    init() { for (const p of mySquad()) { const k = str(p); p.age = rint(17, 20); p.a = p.a.map(v => clamp(v - 2.5, 4, 98)); p.pot = clamp(k + rnd(8, 20), 30, 92); p.wage = Math.round(wageFor(p) * .8 / 10) * 10; p.ct = rint(3, 5); } }, stars: E => E.move > 0 ? 4 - E.season : 0 },
  kasse: { t: 'Leere Kasse', x: 'Zweite Liga, 2 Millionen Euro Schulden. Bring das Konto ins Plus und bleib in der Liga.', lg: 1, n: 1, g: ['Schulden getilgt', 'Mindestens 1 Mio. €', 'Mindestens 2,5 Mio. €'],
    init() { G.fin.bal = -2e6; G.board.goals = G.board.goals.filter(g => g.k !== 'bal'); }, stars: E => E.move < 0 ? 0 : G.fin.bal >= 2.5e6 ? 3 : G.fin.bal >= 1e6 ? 2 : G.fin.bal >= 0 ? 1 : 0 },
  pokal: { t: 'Pokalschreck', x: 'Als Drittligist im Pokal für Furore sorgen. Du hast zwei Saisons Zeit.', lg: 2, n: 2, g: ['Achtelfinale erreichen', 'Halbfinale erreichen', 'Pokal gewinnen'],
    init() {}, stars: () => CHALL.pokal.now(), now: () => { const r = cupReached(G.me); return r >= 6 ? 3 : r >= 4 ? 2 : r >= 2 ? 1 : 0; } },
  durch: { t: 'Durchmarsch', x: 'Von der Dritten in die Erste Liga, so schnell es geht.', lg: 2, n: 4, g: ['In vier Saisons', 'In drei Saisons', 'In zwei Saisons'],
    init() {}, stars: E => E.move > 0 && E.lg === 1 ? clamp(5 - E.season, 1, 3) : 0 },
  double: { t: 'Das Double', x: 'Erste Liga, eine Saison: Hol die Meisterschaft und den Pokal.', lg: 0, n: 1, g: ['Platz 3 oder besser', 'Meister oder Pokalsieger', 'Beides'],
    init() {}, stars: E => { const c = G.cup && G.cup.win === G.me, m = E.rank === 1; return c && m ? 3 : c || m ? 2 : E.rank <= 3 ? 1 : 0; } },
};
function startChallenge(k) { const C = CHALL[k]; G.ch = { k, st: 0, s: 0, end: C.n }; C.init(); autoLineup(); news('verein', `Herausforderung „${C.t}“: ${C.x}`); }
/* Zwischenstand während der Saison (nur, wo er schon sicher ist) */
function chCheck() { const c = G.ch; if (!c || c.st || !CHALL[c.k].now) return; c.s = Math.max(c.s, CHALL[c.k].now()); if (c.s === 3) c.st = 1; }
function chSeason(E) {
  const c = G.ch; if (!c || c.st) return; c.s = Math.max(c.s, CHALL[c.k].stars(E)); const last = G.season >= c.end;
  if (G.sacked) c.st = c.s ? 1 : -1; else if (c.s === 3 || (c.s && !CHALL[c.k].now) || last) c.st = c.s ? 1 : -1;
  if (c.st) news('verein', c.st > 0 ? `Herausforderung „${CHALL[c.k].t}“ geschafft: ${c.s} von 3 Sternen.` : `Herausforderung „${CHALL[c.k].t}“ nicht geschafft.`);
}

/* Vorzeitiges Ende, zum Beispiel durch eine Entlassung */
function chOver() { const c = G.ch; if (!c || c.st) return; c.st = c.s ? 1 : -1; news('verein', `Herausforderung „${CHALL[c.k].t}“ beendet: ${c.s} von 3 Sternen.`); }

/* ---------- Erfolge ----------
   when: 'day' nach einem eigenen Spiel, 'end' am Saisonende, 'ch' nach einer Herausforderung, 'act' nach einer Entscheidung. d enthält, was gerade passiert ist. */
const ACH = [
  ['sieg', 'Erster Sieg', 'Gewinne ein Spiel.', 'day', d => d.pts === 3],
  ['hoch', 'Schützenfest', 'Gewinne mit vier Toren Unterschied.', 'day', d => d.g - d.o >= 4],
  ['wende', 'Wende', 'Gewinne nach einem Rückstand von zwei Toren.', 'day', d => d.won && d.worst <= -2],
  ['spaet', 'Letzte Minute', 'Erziele den Siegtreffer ab der 88. Minute.', 'day', d => d.pts === 3 && d.g - d.o === 1 && d.lastOwn >= 88],
  ['joker', 'Glückliches Händchen', 'Ein Einwechselspieler trifft.', 'day', d => d.joker],
  ['jung', 'Frühreif', 'Ein Spieler bis 19 Jahre schießt ein Tor.', 'day', d => d.kid],
  ['dreier', 'Dreierpack', 'Einer deiner Spieler trifft dreimal in einem Spiel.', 'day', d => d.hat],
  ['serie5', 'Fünf am Stück', 'Gewinne fünf Ligaspiele in Folge.', 'day', d => d.form.endsWith('SSSSS')],
  ['zehn', 'Ungeschlagen', 'Bleibe zehn Ligaspiele ohne Niederlage.', 'day', d => /[SU]{10}$/.test(d.form)],
  ['voll', 'Ausverkauft', 'Fülle dein Stadion bis auf den letzten Platz.', 'day', d => d.att && d.att >= cap(my())],
  ['elfer', 'Nerven aus Stahl', 'Gewinne ein Elfmeterschießen.', 'day', d => d.won && d.so],
  ['schreck', 'Favoritenschreck', 'Wirf einen Verein aus einer höheren Liga aus dem Pokal.', 'day', d => d.cup !== undefined && d.won && d.up],
  ['finale', 'Endstation Finale', 'Erreiche das Pokalfinale.', 'day', d => d.cup === 4 && d.won],
  ['pokal', 'Pokalsieger', 'Gewinne den Pokal.', 'day', d => d.cup === 5 && d.won],
  ['rede', 'Kabinenpredigt', 'Gewinne nach Ansprache und Rückstand zur Halbzeit.', 'day', d => d.won && d.talked && d.half < 0],
  ['wort', 'Wort gehalten', 'Löse ein Siegversprechen aus der Pressekonferenz ein.', 'day', d => d.prom === true],
  ['presse', 'Medienprofi', 'Beantworte zehn Pressefragen.', 'act', d => d.n.press >= 10],
  ['talente', 'Talentschmiede', 'Gib fünf Jugendspielern einen Vertrag.', 'act', d => d.n.youth >= 5],
  ['handel', 'Guter Riecher', 'Verkaufe einen Spieler für das 1,5-Fache seines Marktwerts.', 'act', d => d.deal >= 1.5],
  ['bau', 'Baumeister', 'Baue eine Einrichtung oder Tribüne voll aus.', 'day', () => my().stands.some(l => l >= 7) || Object.values(my().fac).some(l => l >= 5)],
  ['reich', 'Volle Kasse', 'Habe 20 Millionen Euro auf dem Konto.', 'day', () => G.fin.bal >= 2e7],
  ['ziele', 'Musterschüler', 'Erfülle alle Saisonziele des Vorstands.', 'end', E => E.goals.every(g => g[1])],
  ['auf', 'Aufsteiger', 'Steige auf.', 'end', E => E.move > 0],
  ['kanone', 'Kanone im Kader', 'Stelle den Torschützenkönig.', 'end', E => E.top[2] === E.c],
  ['meister', 'Meister', 'Werde Meister der Ersten Liga.', 'end', E => !E.lg && E.rank === 1],
  ['double', 'Double', 'Gewinne Meisterschaft und Pokal in einer Saison.', 'end', E => !E.lg && E.rank === 1 && E.cup === 6],
  ['treue', 'Vereinslegende', 'Bleibe fünf Saisons bei einem Verein.', 'end', E => G.hist.length >= 5 && G.hist.slice(0, 5).every(h => h.c === E.c)],
  ['stern', 'Herausforderer', 'Schaffe eine Herausforderung.', 'ch', () => G.ch && G.ch.st > 0],
  ['stern3', 'Drei Sterne', 'Schaffe eine Herausforderung mit drei Sternen.', 'ch', () => G.ch && G.ch.st > 0 && G.ch.s === 3],
];
/* Freischaltungen: [Name, nötige Punkte]. Ein Erfolg zählt einen Punkt, jeder Stern einer Herausforderung ebenfalls. Nur Aussehen, kein Vorteil. */
const LOOKS = {
  rasen: ['Rasenmuster', [['Streifen', 0], ['Karo', 3], ['Diagonal', 9], ['Kreise', 16]]],
  ball: ['Spielball', [['Klassisch', 0], ['Orange', 2], ['Neongelb', 7], ['Gold', 22]]],
  jubel: ['Torjubel', [['Banner', 0], ['Konfetti', 5], ['Bengalos', 12], ['Feuerwerk', 19]]],
};
const LOOK = { rasen: 0, ball: 0, jubel: 0 };          // was gerade angezeigt wird
const PKEY = 'fsj-fm-profil';
const cleanProfile = o => {
  const p = { a: {}, n: { press: 0, youth: 0 }, ch: {}, look: { rasen: 0, ball: 0, jubel: 0 } }; if (!o || typeof o !== 'object') return p;
  for (const [k] of ACH) if (o.a?.[k]) p.a[k] = 1; for (const k in p.n) p.n[k] = Math.max(0, Math.floor(+o.n?.[k]) || 0); for (const k in CHALL) if (o.ch?.[k]) p.ch[k] = clamp(Math.floor(+o.ch[k]) || 0, 0, 3);
  for (const k in LOOKS) p.look[k] = clamp(Math.floor(+o.look?.[k]) || 0, 0, 3); return p;
};
const points = p => Object.keys(p.a).length + sum(Object.values(p.ch));
const lookOf = (p, k) => { const i = p.look[k]; return points(p) >= LOOKS[k][1][i][1] ? i : 0; };
/* Neue Erfolge zu einem Anlass; trägt sie ein und liefert ihre Namen */
function award(p, when, d) { const got = []; for (const [k, t, , w, f] of ACH) if (w === when && !p.a[k] && f(d)) { p.a[k] = 1; got.push(t); } return got; }
/* Was ein eigenes Spiel für die Erfolge hergibt */
function dayFacts(m, i, res) {
  const S = m.s[i], O = m.s[1 - i], all = [...S.on, ...S.off]; let d = 0, worst = 0, lastOwn = 0, half = 0; for (const g of m.goals) { d += g.s === i ? 1 : -1; worst = Math.min(worst, d); if (g.s === i) lastOwn = g.m; if (g.m <= 45) half = d; }
  return { ...res, g: S.g, o: O.g, won: res.won ?? res.pts === 3, worst, lastOwn, half, joker: all.some(q => q.from && q.g), kid: all.some(q => q.p.age <= 19 && q.g), hat: all.some(q => q.g >= 3), so: m.so, talked: S.talked, att: G.lastRes.att, form: table(my().lg).find(r => r.id === G.me).f.join(''), up: G.clubs[O.id].lg < my().lg };
}
