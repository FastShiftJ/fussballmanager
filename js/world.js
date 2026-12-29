'use strict';
/* Spielwelt: Erzeugung, Spieltage, Training, Finanzen, Transfers, Vorstand, Saisonwechsel.
   Der gesamte Spielstand liegt in G und wird als JSON gespeichert. */

let G = null, SQC = null;
const WEEKS = 34;
const SQUAD = ['TW', 'IV', 'IV', 'LV', 'RV', 'DM', 'ZM', 'ZM', 'LA', 'RA', 'ST', 'OM', 'ST', 'TW', 'IV', 'IV', 'LV', 'RV', 'DM', 'ZM', 'LA', 'ST'];
const BIAS = {
  TW: [-15, -20, -10, -40, -20, 0, 0], IV: [-6, -10, -8, -28, 3, 4, -55], LV: [6, -2, -1, -20, 0, -3, -55], RV: [6, -2, -1, -20, 0, -3, -55],
  DM: [-5, -1, 2, -14, 3, 3, -55], ZM: [-3, 2, 4, -6, -5, -3, -55], OM: [1, 4, 3, 1, -22, -8, -55], LA: [6, 4, -2, -1, -22, -8, -55], RA: [6, 4, -2, -1, -22, -8, -55], ST: [2, -1, -9, 4, -28, 2, -55],
};

/* ---------- Spieler ---------- */
function newPlayer(o, pos, age, cl) {
  const [fn, ln] = newName(), p = { id: G.pid++, fn, ln, age, pos, cl, a: BIAS[pos].map(d => clamp(o + d + gauss() * 6, 5, 97)) };
  const k = o - str(p); p.a = p.a.map(v => clamp(v + k, 4, 98));
  p.pot = clamp(str(p) + (age < 24 ? (24 - age) * rnd(.3, 2.6) : age < 28 ? rnd(0, 2.5) : 0), 20, 97);
  Object.assign(p, { fit: rint(88, 100), mor: rint(52, 78), inj: null, sus: 0, yc: 0, ct: rint(1, 4), wage: 0, no: 0, tl: 0, ex: 0, sm: .4, look: rint(0, 9999), s: zeroStats(), c: { m: 0, g: 0 } });
  p.wage = Math.round(wageFor(p) * rnd(.85, 1.1) / 10) * 10; G.pl[p.id] = p; SQC = null; return p;
}
const zeroStats = () => ({ m: 0, st: 0, g: 0, a: 0, y: 0, r: 0, n: 0, cs: 0 });
const pname = p => p.fn + ' ' + p.ln, sname = p => p.fn[0] + '. ' + p.ln;
function wageFor(p) { return Math.round(5600 * Math.pow(1.125, str(p) - 60) / 50) * 50 + 150; }
function value(p) {
  const s = str(p), base = 1.15e6 * Math.pow(1.168, s - 60), a = p.age;
  const af = a <= 20 ? 1.25 : a <= 24 ? 1.2 : a <= 27 ? 1.08 : a <= 29 ? .9 : a <= 31 ? .62 : a <= 33 ? .35 : .15;
  const pf = 1 + Math.max(0, p.pot - s) * .045 * (a < 25 ? 1 : .4), cf = p.ct <= 0 ? .4 : p.ct === 1 ? .72 : p.ct === 2 ? .92 : 1;
  return nice(base * af * pf * cf * (p.inj && p.inj.w > 6 ? .8 : 1));
}
function nice(v) { if (v < 1000) return Math.round(v / 50) * 50; const e = Math.pow(10, Math.floor(Math.log10(v)) - 1); return Math.round(v / e) * e; }
const eur = v => { const n = v < 0 ? '−' : '', a = Math.abs(v); return n + (a >= 1e6 ? (a / 1e6).toLocaleString('de-DE', { maximumFractionDigits: a < 1e7 ? 2 : 1 }) + ' Mio. €' : a >= 1e4 ? Math.round(a / 1e3).toLocaleString('de-DE') + ' Tsd. €' : Math.round(a).toLocaleString('de-DE') + ' €'); };
const moodWord = m => m >= 82 ? 'begeistert' : m >= 66 ? 'gut' : m >= 48 ? 'zufrieden' : m >= 30 ? 'unzufrieden' : 'verärgert';
const potWord = p => { const d = p.pot - str(p); return p.age > 28 || d < 1 ? 'ausgereizt' : d < 4 ? 'etwas Luft' : d < 9 ? 'großes Talent' : 'Ausnahmetalent'; };

function squads() {
  if (SQC) return SQC; SQC = Array.from({ length: G.clubs.length }, () => []); SQC.free = [];
  for (const k in G.pl) { const p = G.pl[k]; (p.cl < 0 ? SQC.free : SQC[p.cl]).push(p); } return SQC;
}
const squad = c => squads()[c];
const rosterChanged = () => { SQC = null; };
const my = () => G.clubs[G.me];
const mySquad = () => squad(G.me);

/* ---------- Trainer ----------
   Allein gibt es genau einen Trainer, seine Felder liegen direkt in G. Im Mehrspieler führt der Gastgeber in G.men
   alle Trainer; direkt in G liegt immer der gerade handelnde (CUR), sonst der Gastgeber selbst. So bleiben alle
   Funktionen dieselben. bot: Der Mensch ist gegangen, sein Verein läuft wie jeder andere vom Computer geführte. */
const MGR_KEYS = ['me', 'mgr', 'form', 'tac', 'auto', 'xi', 'bench', 'train', 'talk', 'fin', 'board', 'offers', 'youth', 'cool', 'sacked', 'jobs', 'news', 'hist', 'end', 'lastRes', 'press'];
let CUR = 0;
const newManager = (mgr, me) => ({ me, mgr: mgr || 'Trainer', form: '4-4-2', tac: DEFTAC(), auto: true, xi: [], bench: [], train: { f: 'ausgewogen', i: 1 }, talk: 0, fin: null, board: null, offers: [], youth: [], cool: {}, sacked: false, jobs: [], news: [], hist: [], end: null, lastRes: null, press: newPress() });
function setWorld(o) { G = o; SQC = null; CUR = 0; NEGS.clear(); }
const moveMgr = (from, to) => { for (const k of MGR_KEYS) to[k] = from[k]; };
/* Führt f aus der Sicht von Trainer i aus. */
function as(i, f) {
  if (!G.men || i === CUR) return f(); const was = CUR;
  moveMgr(G, G.men[was]); moveMgr(G.men[i], G); CUR = i;
  try { return f(); } finally { moveMgr(G, G.men[i]); moveMgr(G.men[was], G); CUR = was; }
}
const each = f => G.men ? G.men.map((m, i) => m.bot ? null : as(i, () => f(i))) : [f(0)];
/* Trainer eines Vereins: das Objekt mit seinen Feldern oder null, wenn der Computer ihn führt. */
const mgrOf = c => c === G.me ? G : G.men && G.men.find((m, i) => i !== CUR && !m.bot && m.me === c) || null;
const human = c => !!mgrOf(c);
const forClub = (c, f) => { if (c === G.me) f(); else if (human(c)) as(G.men.findIndex((m, i) => i !== CUR && !m.bot && m.me === c), f); };
function teamStr(c, all) { const sq = squad(c).filter(p => all || available(p)); if (sq.length < 11) return 40; const f = G.clubs[c].form; const xi = bestXI(sq, f, strAt); return sum(xi, (p) => p ? str(p) : 30) / 11; }
function numberSquad(c) {
  const sq = squad(c), used = new Set(sq.map(p => p.no).filter(Boolean)), seen = new Set(), pref = { TW: [1, 22], LV: [3, 13], IV: [4, 5, 15], RV: [2, 12], DM: [6, 14], ZM: [8, 16, 18], OM: [10, 20], LA: [11, 17], RA: [7, 19], ST: [9, 21, 23] };
  for (const p of sq.sort((a, b) => str(b) - str(a))) { if (p.no && !seen.has(p.no)) { seen.add(p.no); continue; } let n = pref[p.pos].find(q => !used.has(q)); if (!n) { n = 2; while (used.has(n)) n++; } p.no = n; used.add(n); seen.add(n); }
}

/* ---------- Neue Welt ---------- */
function newWorld(mgr, me, over = {}) {
  setWorld({ v: 1, pid: 1, season: 1, md: 0, clubs: [], pl: {}, lg: [[], [], []], fx: [], shop: {}, ...newManager(mgr, me) });
  CLUBS.forEach(([n, s, c1, c2, st], i) => {
    const lg = Math.floor(i / 18), q = Math.random(), o = over[i] || {};
    G.clubs.push({ id: i, n: o.n || n, s: o.s || s, c1: o.c1 || c1, c2: o.c2 || c2, st: o.st || st, cr: o.cr ?? i % 6, lg, rep: [63.5, 54, 45][lg] + q * [10, 8.5, 8][lg], fans: Math.round([17000, 7000, 2300][lg] * (1 + q * 1.35) * rnd(.9, 1.1)), form: pick(FORM_KEYS), tac: aiTac(), stands: [0, 0, 0, 0] });
    G.lg[lg].push(i);
  });
  for (const c of G.clubs) {
    SQUAD.forEach((pos, k) => { const age = clamp(Math.round(k < 11 ? 26 + gauss() * 6 : 23 + gauss() * 8), 17, 35); newPlayer(c.rep + (k < 13 ? 1.5 : -3.5) + gauss() * 3.2 - (age < 20 ? 4 : 0), pos, age, c.id); });
    initStadium(c); numberSquad(c.id);
  }
  for (let i = 0; i < 40; i++) newPlayer(rnd(40, 64), pick(POS), rint(19, 33), -1).ct = 0;
  makeFixtures(); makeCup(); startJob(me, true); return G;
}
function aiTac() { const b = PRESETS[pick(['Ausgewogen', 'Ausgewogen', 'Ballbesitz', 'Konter', 'Gegenpressing', 'Flügelspiel'])], t = {}; for (const k in b) t[k] = clamp(Math.round(b[k] + gauss() * 14), 5, 95); return t; }
const STAND = ['Nordtribüne', 'Osttribüne', 'Südtribüne', 'Westtribüne'];
const SCAP = [600, 1300, 2400, 4200, 7000, 11000, 16000, 22000], SCOST = [0, 120e3, 300e3, 800e3, 2.1e6, 5e6, 10e6, 18e6], SWEEK = [0, 3, 4, 6, 8, 10, 12, 15];
const cap = c => sum(c.stands.map((l, i) => c.build && c.build.k === 's' + i ? SCAP[l] / 2 : SCAP[l]));
function initStadium(c) { const want = c.fans * 1.05; c.stands = [0, 0, 0, 0]; for (let g = 0; g < 28 && cap(c) < want; g++) { const i = [0, 2, 1, 3][g % 4]; if (c.stands[i] < 7) c.stands[i]++; } c.fac = { train: 2 - c.lg + 1, youth: 2 - c.lg + 1, med: 2 - c.lg, shop: 2 - c.lg }; c.build = null; }
const FAC = {
  train: ['Trainingszentrum', 'Spieler entwickeln sich schneller.'], youth: ['Nachwuchszentrum', 'Mehr und bessere Talente zum Saisonstart.'],
  med: ['Medizinische Abteilung', 'Schnellere Erholung, kürzere Ausfälle.'], shop: ['Fanshop', 'Mehr Einnahmen aus Fanartikeln.'],
};
const facCost = l => nice(140e3 * Math.pow(2.7, l));

/* ---------- Spielplan ---------- */
function makeFixtures() {
  G.fx = G.lg.map(ids => {
    const t = shuffle(ids.slice()), n = 18, R = [];
    for (let r = 0; r < n - 1; r++) { const day = []; for (let i = 0; i < n / 2; i++) { const a = t[i], b = t[n - 1 - i]; day.push((i === 0 ? r % 2 : i % 2) ? [b, a, -1, -1] : [a, b, -1, -1]); } R.push(day); t.splice(1, 0, t.pop()); }
    return [...R, ...R.map(d => d.map(([a, b]) => [b, a, -1, -1]))];
  });
}
function table(lg, upto = WEEKS) {
  const T = {}; for (const id of G.lg[lg]) T[id] = { id, sp: 0, s: 0, u: 0, n: 0, t: 0, g: 0, p: 0, f: [] };
  for (let d = 0; d < Math.min(upto, WEEKS); d++) for (const [h, a, x, y] of G.fx[lg][d]) { if (x < 0) continue; const H = T[h], A = T[a]; H.sp++; A.sp++; H.t += x; H.g += y; A.t += y; A.g += x; if (x > y) { H.s++; A.n++; H.p += 3; H.f.push('S'); A.f.push('N'); } else if (x < y) { A.s++; H.n++; A.p += 3; A.f.push('S'); H.f.push('N'); } else { H.u++; A.u++; H.p++; A.p++; H.f.push('U'); A.f.push('U'); } }
  if (G.ded) for (const id in G.ded) if (T[id]) T[id].p -= G.ded[id];
  return Object.values(T).sort((a, b) => b.p - a.p || (b.t - b.g) - (a.t - a.g) || b.t - a.t || a.id - b.id);
}
const rankOf = (c, tb) => (tb || table(G.clubs[c].lg)).findIndex(r => r.id === c) + 1;
const fixtureOf = (c, d) => { const f = G.fx[G.clubs[c].lg][d]; return f && f.find(m => m[0] === c || m[1] === c); };

/* ---------- Trainerjob, Vorstand, Sponsoren ---------- */
function startJob(c, first) {
  G.me = c; const k = my(); G.form = k.form; G.tac = first ? DEFTAC() : { ...k.tac }; G.sacked = false; G.jobs = []; G.offers = []; G.youth = []; G.cool = {};
  G.fin = { bal: nice([14e6, 3.2e6, 750e3][k.lg] * rnd(.85, 1.2)), led: {}, wk: [], price: [28, 19, 12][k.lg], sp: null, spo: [] };
  G.board = { conf: 60, goals: [], warn: 0 }; autoLineup(); setGoals(); sponsorOffers(); makeYouth();
  news('verein', `Willkommen beim ${k.n}! Der Vorstand erwartet: ${G.board.goals[0].t}.`);
}
const LTGT = { 1: 'Meister werden', 3: 'Unter die ersten 3', 6: 'Mindestens Platz 6', 9: 'Mindestens Platz 9', 12: 'Mindestens Platz 12', 15: 'Klassenerhalt (Platz 15 oder besser)' };
function setGoals() {
  const k = my(), r = [...G.lg[k.lg]].map(c => [teamStr(c, 1), c]).sort((a, b) => b[0] - a[0]).findIndex(z => z[1] === G.me) + 1;
  const tg = k.lg === 0 && r <= 2 ? 1 : r <= 4 ? 3 : r <= 7 ? 6 : r <= 10 ? 9 : r <= 13 ? 12 : 15;
  const ex = shuffle([{ k: 'bal', v: nice(Math.max(G.fin.bal * 1.1, [5e6, 1.2e6, 300e3][k.lg])) }, { k: 'u21', v: 60 }, { k: 'fans', v: nice(k.fans * .92) }, { k: 'goals', v: r < 9 ? 55 : 45 }]).slice(0, 2);
  const txt = { bal: v => `Kontostand am Saisonende: mindestens ${eur(v)}`, u21: v => `Mindestens ${v} Einsätze für Spieler bis 21 Jahre`, fans: v => `Im Schnitt mindestens ${v.toLocaleString('de-DE')} Zuschauer`, goals: v => `Mindestens ${v} Tore schießen` };
  G.board.goals = [{ k: 'rank', v: tg, t: LTGT[tg] + (tg === 3 && k.lg ? ' (Aufstieg)' : ''), w: 3 }, ...ex.map(g => ({ ...g, t: txt[g.k](g.v), w: 1 }))]; G.board.u21 = 0; G.board.att = []; G.board.exp = r;
}
function goalState(g) {
  switch (g.k) {
    case 'rank': { if (!G.md) return { now: 'Saisonstart', ok: false, f: 0 }; const r = rankOf(G.me); return { now: 'Platz ' + r, ok: r <= g.v, f: clamp((19 - r) / (19 - g.v), 0, 1) }; }
    case 'bal': return { now: eur(G.fin.bal), ok: G.fin.bal >= g.v, f: clamp(G.fin.bal / g.v, 0, 1) };
    case 'u21': return { now: G.board.u21 + ' Einsätze', ok: G.board.u21 >= g.v, f: clamp(G.board.u21 / g.v, 0, 1) };
    case 'fans': { const a = G.board.att, m = a.length ? Math.round(sum(a) / a.length) : 0; return { now: m ? m.toLocaleString('de-DE') + ' im Schnitt' : 'noch kein Heimspiel', ok: m >= g.v, f: clamp(m / g.v, 0, 1) }; }
    case 'goals': { const t = table(my().lg).find(r => r.id === G.me).t; return { now: t + (t === 1 ? ' Tor' : ' Tore'), ok: t >= g.v, f: clamp(t / g.v, 0, 1) }; }
  }
}
function conf(d) { G.board.conf = clamp(G.board.conf + d, 0, 100); }
function sponsorOffers() {
  const l = my().lg, b = [115e3, 38e3, 11e3][l] * (.8 + my().fans / [40e3, 16e3, 5.4e3][l] * .4), N = shuffle(['Quellblitz Limonaden', 'Nordlicht Fahrräder', 'Kachelwerk Oehme', 'Brummbär Logistik', 'Sonnendach Solar', 'Pfefferkorn Gewürze', 'Hafenglück Matratzen', 'Turbo-Tapir Reifen', 'Mondkeks Backwaren']);
  G.fin.sp = null; G.fin.spo = [{ n: N[0], w: nice(b), p: 0, z: 0, d: 'Fester Betrag, kein Risiko' }, { n: N[1], w: nice(b * .62), p: nice(b * .75), z: 0, d: 'Weniger fest, dafür Prämie je Sieg' }, { n: N[2], w: nice(b * .72), p: 0, z: nice(b * 17), d: 'Bonus am Saisonende bei Platz 1 bis 6' }];
}
function chooseSponsor(i) { G.fin.sp = G.fin.spo[i]; G.fin.spo = []; }
function newsTo(M, t, x, k) { if (!M) return; M.news.unshift({ s: G.season, d: G.md + 1, t, x, k }); if (M.news.length > 70) M.news.length = 70; }
const news = (t, x, k) => newsTo(G, t, x, k);

/* ---------- Aufstellung des eigenen Teams ---------- */
function autoLineup(fresh) {
  const ok = mySquad().filter(available), xi = bestXI(ok, G.form, fresh ? (p, q) => strAt(p, q) * (p.fit < 80 ? .75 : 1) * (.6 + .4 * p.fit / 100) : slotScore);
  G.xi = xi.map(p => p ? p.id : null); G.bench = bestBench(ok, xi).map(p => p.id);
}
function cleanLineup(fill) {
  const ok = id => { const p = G.pl[id]; return p && p.cl === G.me && (!fill || available(p)); };
  G.xi = G.xi.map(id => ok(id) ? id : null); while (G.xi.length < 11) G.xi.push(null); G.bench = G.bench.filter(id => ok(id) && !G.xi.includes(id)).slice(0, 9);
  if (!fill) return [];
  const slots = FORMATIONS[G.form], got = [];
  G.xi.forEach((id, i) => { if (id) return; const c = mySquad().filter(p => available(p) && !G.xi.includes(p.id)).sort((a, b) => slotScore(b, slots[i][0]) - slotScore(a, slots[i][0]))[0]; if (c) { G.xi[i] = c.id; got.push(c); G.bench = G.bench.filter(b => b !== c.id); } });
  if (G.bench.length < 9) for (const p of bestBench(mySquad().filter(available), G.xi.map(i => G.pl[i]).filter(Boolean), 9)) if (G.bench.length < 9 && !G.bench.includes(p.id)) G.bench.push(p.id);
  return got;
}
function setFormation(f) { const ps = G.xi.map(i => G.pl[i]).filter(Boolean); G.form = f; if (ps.length < 11) return cleanLineup(true); G.xi = bestXI(ps, f).map(p => p ? p.id : null); }

/* ---------- Spieltag ---------- */
function sideOf(c) {
  if (c !== G.me && human(c)) { let s; forClub(c, () => s = sideOf(c)); return s; }
  if (c === G.me) { cleanLineup(true); return { id: c, form: G.form, tac: G.tac, xi: G.xi.map(i => G.pl[i] || null), bench: G.bench.map(i => G.pl[i]), human: true, auto: G.auto, mom: true }; }
  const k = G.clubs[c], sq = squad(c).filter(available), xi = bestXI(sq, k.form); return { id: c, form: k.form, tac: k.tac, xi, bench: bestBench(sq, xi) };
}
const matchFor = (f, cup) => new Match(sideOf(f[0]), sideOf(f[1]), cup);
/* Alle Partien des Tages. An Pokaltagen nur die Pokalrunde, sonst die Liga und dazu eine Pokalrunde ohne menschliche Beteiligung. own: nur die eigenen Partien der Trainer oder nur die übrigen */
function dayFixtures(own) {
  const o = [], add = (lg, cup) => f => { if ((human(f[0]) || human(f[1])) === own) o.push({ lg, f, m: null, cup }); };
  if (!cupDay()) G.fx.forEach((l, i) => l[G.md].forEach(add(i, false))); if (cupDue()) G.cup.cur.forEach(add(-1, true)); return o;
}

function applyMatch(m, f, cup) {
  f[2] = m.s[0].g; f[3] = m.s[1].g;
  for (const s of m.s) {
    const o = m.s[1 - s.i], all = [...s.on, ...s.off], mine = mgrOf(s.id);
    for (const p of squad(s.id)) { if (!cup) p.sm = p.sm * .82; if (p.sus > 0) p.sus--; }
    for (const q of all) {
      const p = q.p, min = clamp((q.to ?? 90) - (q.from || 0), 0, 90), n = m.grade(q); p.fit = Math.min(p.fit, q.fit); p.c.m++; p.c.g += q.g; p.last = n; p.sm = Math.min(1, p.sm + (cup ? .06 : .18) * Math.max(.35, min / 90));
      if (!cup) { p.s.m++; if (!q.from) p.s.st++; p.s.g += q.g; p.s.a += q.a; p.s.n += n; } // Bestenlisten zählen nur die Liga
      if (mine && p.age <= 21) mine.board.u21++;
      if (!cup && q.pos === 'TW' && !o.g && min > 60) p.s.cs++;
      if (q.red) { p.s.r++; p.sus = q.red === 1 ? rint(2, 3) : 1; } else if (q.yel) { p.s.y++; p.yc++; if (p.yc % 5 === 0) p.sus = 1; }
      if (q.inj) hurt(p, q.inj[0], q.inj[1], mine);
      p.mor = clamp(p.mor + (s.g > o.g ? 1.8 : s.g < o.g ? -1.8 : 0) + (3.5 - n) * 1.1, 5, 99);
      if (mine && p.sus) newsTo(mine, 'kader', `${pname(p)} ist für ${p.sus === 1 ? 'das nächste Spiel' : p.sus + ' Spiele'} gesperrt.`);
    }
  }
}
function hurt(p, n, w, mine) { const k = p.cl >= 0 ? G.clubs[p.cl].fac.med : 0; w = Math.max(1, Math.round(w * (1 - k * .07))); p.inj = { n, w: w + 1 }; p.mor = Math.max(10, p.mor - 5); newsTo(mine, 'verletzt', `${pname(p)} fällt mit ${n} etwa ${w} ${w === 1 ? 'Woche' : 'Wochen'} aus.`); }

function attendance(f) {
  const k = my(), l = k.lg, base = [28, 19, 12][l], opp = G.clubs[f[0] === G.me ? f[1] : f[0]], tb = table(l), r = rankOf(G.me, tb), row = tb[r - 1], frm = row.f.slice(-5), mo = frm.length ? sum(frm, x => x === 'S' ? 1 : x === 'U' ? .4 : 0) / frm.length : .5;
  const d = k.fans * (.72 + mo * .3 + (18 - r) / 18 * .22) * Math.pow(G.fin.price / base, -1.15) * (.92 + opp.fans / [40e3, 16e3, 5.4e3][l] * .12) * rnd(.95, 1.05); return Math.round(Math.min(cap(k), d));
}
function book(cat, v) { G.fin.bal += v; G.fin.led[cat] = (G.fin.led[cat] || 0) + v; }

/* Nach den Spielen: alles verbuchen und eine Woche weiter. all: [{ m, f }] mit allen Partien des Spieltags.
   Liefert je Trainer { pts, bal, conf } mit Punkten und Veränderungen. */
function playDay(all) {
  if (all.every(o => o.cup)) return playCup(all);
  const side = all.filter(o => o.cup); all = all.filter(o => !o.cup);
  const by = c => all.find(o => o.f[0] === c || o.f[1] === c), pre = each(() => {
    const f = fixtureOf(G.me, G.md), home = f[0] === G.me, opp = home ? f[1] : f[0];
    return { home, att: attendance(f), exp: sig((teamStr(G.me) - teamStr(opp) + (home ? 1.5 : -1.5)) / 5.5) * 2.5 + .15, bal: G.fin.bal, conf: G.board.conf };
  });
  for (const o of all) applyMatch(o.m, o.f);
  if (side.length) bookCup(side);
  const res = each(i => {
    const { home, att, exp, ...was } = pre[i], { m, f } = by(G.me), me = m.s[home ? 0 : 1], ot = m.s[home ? 1 : 0], pts = me.g > ot.g ? 3 : me.g === ot.g ? 1 : 0;
    G.lastRes = { h: f[0], a: f[1], x: f[2], y: f[3], d: G.md, att: home ? att : 0 };
    if (home) { book('Eintrittskarten', att * G.fin.price); G.board.att.push(att); }
    if (pts === 3 && G.fin.sp && G.fin.sp.p) book('Sponsor', G.fin.sp.p);
    conf((pts - exp) * 1.9 + (50 - G.board.conf) * .012); const k = my(); k.fans = Math.round(k.fans * (1 + (pts - 1.3) * .0022));
    news('spiel', `${G.clubs[f[0]].n} ${f[2]}:${f[3]} ${G.clubs[f[1]].n}${home ? `, ${att.toLocaleString('de-DE')} Zuschauer` : ''}`); return { pts, prom: pressPromise(pts), ...was };
  });
  week(); G.md++;
  each(() => {
    if (G.md >= 6 && G.md < WEEKS && G.board.conf < 9) { G.sacked = true; news('verein', 'Der Vorstand hat dich entlassen.'); G.jobs = jobOffers(); if (G.ch) chOver(); } // am letzten Spieltag entscheidet endSeason()
    else if (G.board.conf < 25 && G.md - G.board.warn > 4) { G.board.warn = G.md; news('verein', 'Der Vorstand ist unzufrieden. Es müssen dringend Ergebnisse her.'); }
    cleanLineup(); pressWeek();
  });
  if (G.md >= WEEKS) endSeason();
  each(i => { res[i].bal = G.fin.bal - res[i].bal; res[i].conf = G.board.conf - res[i].conf; }); return res;
}
/* Drei Vereine, die einen entlassenen Trainer nehmen würden */
function jobOffers() { return shuffle(G.clubs.filter(c => !human(c.id) && c.lg >= Math.min(2, my().lg))).sort((a, b) => a.rep - b.rep).slice(0, 14).filter((_, i) => i % 5 === 0).map(c => c.id); }

/* ---------- Woche: Training, Heilung, Laune, Geld, Markt ---------- */
const TRAIN = {
  ausgewogen: ['Ausgewogen', [1, 1, 1, 1, 1, 1, 1], 'Alle Werte steigen gleichmäßig.'], kondition: ['Kondition', [1.6, .3, .3, .3, .5, 2.6, .8], 'Tempo und Physis. Bessere Kondition im Spiel.'],
  technik: ['Ballarbeit', [.4, 2.6, 1.8, .6, .3, .3, .8], 'Technik und Passen.'], angriff: ['Angriff', [.8, 1, .6, 2.8, .2, .5, .5], 'Abschluss und Zug zum Tor.'],
  abwehr: ['Abwehr', [.6, .2, .7, .1, 2.8, 1.2, 1.8], 'Zweikampf, Physis und Torwart.'], erholung: ['Erholung', [.3, .3, .3, .3, .3, .3, .3], 'Kaum Fortschritt, dafür volle Beine und gute Laune.'],
};
const INTENS = [['leicht', .7, 1.3, .4], ['normal', 1, 1, 1], ['hart', 1.35, .68, 2.2]];
function develop(p, w, rate) {
  const s = str(p), a = p.age; let g;
  if (a >= 31) g = -.022 * (a - 30) * (a > 33 ? 1.4 : 1) + rate * .008; else g = Math.min(1, Math.max(0, p.pot - s) / 5) * (a <= 19 ? .16 : a <= 21 ? .14 : a <= 23 ? .11 : a <= 26 ? .06 : .03) * rate * (.55 + p.sm * .75);
  if (!g) return; const W7 = WGT[p.pos]; for (let i = 0; i < 7; i++) { if (i === GKP && p.pos !== 'TW') continue; const age = a >= 31 ? [1.9, .3, .2, .5, .6, 1.7, .4][i] : w[i] * (.55 + W7[i] * 2.4); p.a[i] = clamp(p.a[i] + g * age, 4, 98); }
}
function week() {
  const M = G.clubs.map(c => mgrOf(c.id));
  for (const id in G.pl) {
    const p = G.pl[id], me = p.cl >= 0 ? M[p.cl] : null, k = me && G.clubs[p.cl], tr = me && TRAIN[me.train.f], it = me && INTENS[me.train.i], rest = me && me.train.f === 'erholung', med = p.cl >= 0 ? G.clubs[p.cl].fac.med : 1;
    p.fit = clamp(p.fit + (18.5 + p.a[PHY] * .13 + med * .9) * (me ? it[2] * (rest ? 1.45 : 1) : 1), 20, 100);
    if (p.inj) { p.fit = Math.min(p.fit, 82); if (--p.inj.w <= 0) { p.inj = null; newsTo(me, 'kader', `${pname(p)} ist wieder fit.`); } }
    if (me) {
      if (!p.inj) { develop(p, p.ex ? [0, 1, 2, 3, 4, 5, 6].map(i => (tr[1][i] + (i === p.ex - 1 ? 3.2 : 0)) * .9) : tr[1], it[1] * (.8 + k.fac.train * .12)); if (Math.random() < .0035 * it[3] * (1.5 - p.fit * .008) * (rest ? .3 : 1)) hurt(p, 'Trainingsverletzung', rint(1, 4), me); }
      if (rest) p.mor = Math.min(99, p.mor + 1);
    } else if (!p.inj) develop(p, TRAIN.ausgewogen[1], p.cl < 0 ? .5 : 1.05);
  }
  for (const c of G.clubs) { // Laune: Einsatzzeit gegen Anspruch, Gehalt, Ergebnisse
    const sq = squad(c.id).slice().sort((a, b) => str(b) - str(a)), me = M[c.id];
    sq.forEach((p, i) => { const want = i < 11 ? .72 : i < 16 ? .38 : .14, u = Math.min(0, p.sm - want), pay = clamp(p.wage / wageFor(p) - 1, -.4, .4), t = 66 + u * 55 + pay * 30 + (p.tl && me ? -8 : 0) + (p.inj ? 4 : 0) + (me && p.pro ? -4 : 0); p.mor = clamp(p.mor + (t - p.mor) * .13, 5, 99); });
  }
  each(weekOffice); market();
}
/* Geld, Bauprojekt und Büro eines Trainers */
function weekOffice() {
  const k = my(), l = k.lg, r = rankOf(G.me); book('Gehälter', -sum(mySquad(), p => p.wage)); book('TV-Gelder', nice([165e3, 48e3, 11e3][l] * (1.25 - r * .028))); if (G.fin.sp) book('Sponsor', G.fin.sp.w);
  book('Fanartikel', nice(k.fans * [1.5, 1.1, .8][l] * (.5 + k.fac.shop * .5))); book('Stadion und Betrieb', -nice(cap(k) * 1.5 + sum(Object.values(k.fac)) * [7000, 3000, 900][l] + 2500)); if (G.fin.bal < 0) book('Zinsen', Math.round(G.fin.bal * .004));
  if (G.train.i === 2) book('Stadion und Betrieb', -[9000, 3500, 900][l]);
  G.fin.wk.push(Math.round(G.fin.bal)); if (G.fin.wk.length > 68) G.fin.wk.shift();
  if (G.fin.bal < 0) { conf(G.ch && G.ch.k === 'kasse' && !G.ch.st ? -.2 : -2.2); if (G.fin.wk.slice(-2)[0] >= 0) news('geld', 'Das Konto ist im Minus. Der Vorstand wird ungeduldig.'); }
  if (!G.fin.sp && G.md === 2) { chooseSponsor(0); news('geld', `Ohne deine Entscheidung hat der Vorstand mit ${G.fin.sp.n} abgeschlossen.`); }
  if (k.build && --k.build.w <= 0) { const b = k.build; if (b.k[0] === 's') k.stands[+b.k[1]]++; else k.fac[b.k]++; k.build = null; news('stadion', `Fertig: ${b.k[0] === 's' && b.k.length === 2 ? STAND[+b.k[1]] : FAC[b.k][0]} ist ausgebaut.`); }
  G.talk = 0; for (const p of mySquad()) if (p.pro && G.md - p.pro > 6) { if (p.sm < .45) { p.mor = Math.max(5, p.mor - 14); news('kader', `${pname(p)} ist enttäuscht: Die versprochenen Einsätze blieben aus.`); } delete p.pro; }
  if (G.md === 16 || G.md === 27) { const n = mySquad().filter(p => p.ct === 1).length; if (n) news('kader', `${n} ${n === 1 ? 'Vertrag läuft' : 'Verträge laufen'} am Saisonende aus. Verlängere rechtzeitig, sonst gehen die Spieler ablösefrei.`); }
}
function talk(p, kind) {
  if (G.talk >= 3) return null; G.talk++;
  if (kind === 'lob') { const ok = !p.last || p.last <= 3.5; p.mor = clamp(p.mor + (ok ? rint(3, 7) : -2), 5, 99); return ok ? `${p.fn} freut sich über das Lob.` : `${p.fn} nimmt dir das Lob nach der letzten Leistung nicht ab.`; }
  if (kind === 'tadel') { const ok = p.last > 3.5 && Math.random() < .7; p.mor = clamp(p.mor + (ok ? 2 : -7), 5, 99); if (ok) p.sm = Math.min(1, p.sm + .03); return ok ? `${p.fn} sieht es ein und will es besser machen.` : `${p.fn} fühlt sich ungerecht behandelt.`; }
  p.mor = clamp(p.mor + 10, 5, 99); p.pro = G.md || 1; return `${p.fn} nimmt dich beim Wort: mehr Einsätze in den nächsten Wochen.`;
}

/* ---------- Transfermarkt ---------- */
const windowOpen = () => G.md < 6 || (G.md >= 16 && G.md < 21);
const windowText = () => G.md < 6 ? `Sommerfenster offen, noch ${6 - G.md} Spieltage` : G.md < 16 ? `Geschlossen bis zum 17. Spieltag` : G.md < 21 ? `Winterfenster offen, noch ${21 - G.md} Spieltage` : 'Geschlossen bis zur neuen Saison';
function movePlayer(p, to, wage, years) { const from = p.cl; p.cl = to; p.tl = 0; p.no = 0; p.ex = 0; delete p.pro; p.sm = .4; if (wage) p.wage = wage; if (years) p.ct = years; SQC = null; if (to >= 0) numberSquad(to); if (from >= 0) forClub(from, () => { G.offers = G.offers.filter(o => o.p !== p.id); cleanLineup(); }); if (G.deals) G.deals = G.deals.filter(d => d.p !== p.id); }
function refill(c) { // KI-Kader vollständig halten
  if (human(c)) return; const n = {}; SQUAD.forEach(q => n[q] = (n[q] || 0) + 1); const k = G.clubs[c]; let sq = squad(c);
  for (const q in n) { let have = sq.filter(p => p.pos === q).length; while (have < Math.max(1, n[q] - 1) || (sq.length < 22 && have < n[q])) { const fr = windowOpen() ? squads().free.filter(p => p.pos === q && Math.abs(str(p) - k.rep) < 5)[0] : null; if (fr) movePlayer(fr, c, wageFor(fr), 2); else newPlayer(k.rep - 2 + gauss() * 3, q, rint(18, 26), c); have++; sq = squad(c); } }
  while (sq.length > 25) { const w = sq.slice().sort((a, b) => str(a) - str(b)).find(p => sq.filter(x => x.pos === p.pos).length > n[p.pos]); if (!w) break; w.ct = 0; movePlayer(w, -1); sq = squad(c); } numberSquad(c);
}
function market() {
  if (squads().free.length > 60) squads().free.slice().sort((a, b) => str(a) - str(b)).slice(0, 15).forEach(p => { delete G.pl[p.id]; SQC = null; });
  each(() => { G.offers = G.offers.filter(o => --o.w > 0); }); if (G.deals) G.deals = windowOpen() ? G.deals.filter(d => --d.w > 0) : [];
  if (!windowOpen()) { each(() => { G.offers = []; }); return; }
  for (const c of G.clubs) if (!human(c.id)) for (const p of squad(c.id)) p.tl = p.tl ? (Math.random() < .85 ? 1 : 0) : (Math.random() < (p.mor < 40 ? .06 : p.age > 30 ? .02 : .006) ? 1 : 0);
  for (let i = 0; i < 5; i++) { // Wechsel zwischen anderen Vereinen
    const b = pick(G.clubs); if (human(b.id)) continue; const w = squad(b.id).slice().sort((x, y) => str(x) - str(y))[rint(0, 8)]; if (!w) continue;
    const s = pick(G.clubs); if (s.id === b.id || human(s.id)) continue; const t = squad(s.id).find(p => p.pos === w.pos && str(p) > str(w) + 1 && str(p) < b.rep + 7 && s.lg >= b.lg); if (!t) continue;
    const fee = eur(nice(value(t) * rnd(.9, 1.3))); each(() => { if (s.lg === my().lg || b.lg === my().lg) news('markt', `${pname(t)} wechselt für ${fee} von ${s.n} zu ${b.n}.`); }); movePlayer(t, b.id, wageFor(t), rint(2, 4)); refill(s.id); refill(b.id);
  }
  each(newOffers);
}
/* Angebote anderer Vereine für die eigenen Spieler */
function newOffers() {
  const sq = mySquad().slice().sort((a, b) => str(b) - str(a));
  sq.forEach((p, i) => { if (G.offers.some(o => o.p === p.id) || p.inj && p.inj.w > 5) return; if (Math.random() < (p.tl ? .5 : i < 14 ? .02 : .012)) { const s = str(p), cs = G.clubs.filter(c => !human(c.id) && s > c.rep - 5 && s < c.rep + 9); if (!cs.length) return; const c = pick(cs), fee = nice(value(p) * (p.tl ? rnd(.72, 1.02) : rnd(.95, 1.4))); G.offers.push({ p: p.id, c: c.id, fee, max: nice(value(p) * (p.tl ? rnd(.95, 1.15) : rnd(1.2, 1.75))), pt: 3, w: 3 }); news('markt', `${c.n} bietet ${eur(fee)} für ${pname(p)}.`, 'offers'); } });
}
function acceptOffer(o) { const p = G.pl[o.p]; book('Transfers', o.fee); news('markt', `${pname(p)} wechselt für ${eur(o.fee)} zu ${G.clubs[o.c].n}.`); movePlayer(p, o.c, wageFor(p), 3); refill(o.c); }
function counterOffer(o, v) {
  if (v <= o.fee) return { ok: true, t: 'Einverstanden.' }; o.pt--;
  if (v <= o.max) { if (v <= o.fee * 1.06 || Math.random() < .62) { o.fee = v; return { ok: true, t: `Abgemacht: ${eur(v)}.` }; } o.fee = nice((o.fee + v) / 2); }
  else if (v > o.max * 1.35 || o.pt <= 0) { G.offers = G.offers.filter(q => q !== o); return { gone: true, t: 'Das ist uns zu viel. Wir ziehen das Angebot zurück.' }; }
  else o.fee = nice(Math.max(o.fee, o.fee + (o.max - o.fee) * .5));
  if (o.pt <= 0) return { t: `Unser letztes Wort: ${eur(o.fee)}.` }; return { t: `Wir gehen auf ${eur(o.fee)} hoch.` };
}
/* Verhandlung: erst Ablöse mit dem Verein, dann Vertrag mit dem Spieler */
function openNeg(p) {
  const free = p.cl < 0, own = p.cl === G.me, wait = G.cool[p.id];
  if (wait && wait > (G.season * 100 + G.md)) return { err: 'Die Gegenseite will im Moment nicht mehr verhandeln.' };
  if (!own && G.ch && G.ch.k === 'jugend' && !G.ch.st && p.age > 22) return { err: 'In dieser Herausforderung darfst du nur Spieler bis 22 Jahre holen.' };
  if (!own && !free && !windowOpen()) return { err: 'Das Transferfenster ist geschlossen.' };
  if (!own && mySquad().length >= 30) return { err: 'Dein Kader ist voll (30 Spieler).' };
  if (!own) { const gap = str(p) - teamStr(G.me, 1), lgd = p.cl >= 0 ? my().lg - G.clubs[p.cl].lg : 0; if (gap > 9 + (p.mor < 40 ? 4 : 0) - lgd * 2.5) return { err: `${pname(p)} sieht sich sportlich bei einem stärkeren Verein.` }; }
  const N = { p: p.id, st: own || free ? 'player' : 'club', own, free, pt: 4, msgs: [], fee: 0 };
  if (N.st === 'club') { const sq = squad(p.cl).slice().sort((a, b) => str(b) - str(a)), i = sq.indexOf(p); N.ask = nice(value(p) * (p.tl ? rnd(.85, 1.05) : (i < 6 ? rnd(1.45, 1.9) : i < 13 ? rnd(1.2, 1.5) : rnd(1.02, 1.25)) * (p.mor < 40 ? .9 : 1))); N.seen = nice(N.ask * rnd(1.08, 1.25)); N.msgs.push(['c', `${G.clubs[p.cl].n}: „Für ${pname(p)} stellen wir uns ${eur(N.seen)} vor.“`]); }
  else playerStage(N); return N;
}
function playerStage(N) {
  const p = G.pl[N.p], lgd = p.cl >= 0 && !N.own ? my().lg - G.clubs[p.cl].lg : 0; N.st = 'player'; N.pt = 4;
  N.w = Math.round(wageFor(p) * (N.free ? rnd(.85, 1.05) : rnd(1.02, 1.2)) * (1 + Math.max(0, lgd) * .18) * (N.own ? clamp(1.2 - p.mor / 400, .95, 1.2) : 1) / 50) * 50; if (N.own) N.w = Math.max(N.w, Math.round(p.wage * .95 / 50) * 50);
  N.y = p.age > 31 ? 1 : p.age > 28 ? 2 : rint(2, 4); N.wSeen = Math.round(N.w * rnd(1.08, 1.2) / 50) * 50; N.msgs.push(['p', `${pname(p)}: „Ich stelle mir ${eur(N.wSeen)} pro Woche und ${N.y} ${N.y === 1 ? 'Jahr' : 'Jahre'} vor.“`]);
}
const cool = (id, w) => { G.cool[id] = G.season * 100 + G.md + w; };
function bidClub(N, v) {
  const p = G.pl[N.p], c = G.clubs[p.cl].n; N.msgs.push(['m', `Du bietest ${eur(v)}.`]);
  if (v > G.fin.bal) { N.msgs.push(['i', 'So viel Geld ist nicht auf dem Konto.']); return; }
  if (v >= N.ask) { N.fee = v; N.msgs.push(['c', `${c}: „Einverstanden, ${eur(v)}. Jetzt musst du nur noch den Spieler überzeugen.“`]); playerStage(N); return; }
  const q = v / N.ask; N.pt -= q < .6 ? 2 : 1; if (N.pt <= 0) { N.st = 'dead'; cool(p.id, 4); N.msgs.push(['c', `${c}: „Das führt zu nichts. Wir brechen ab.“`]); return; }
  if (q > .93 && Math.random() < .5) { N.fee = v; N.msgs.push(['c', `${c}: „Na gut, ${eur(v)}. Einverstanden.“`]); playerStage(N); return; }
  N.seen = nice(Math.max(N.ask, N.seen - (N.seen - N.ask) * (q > .8 ? .6 : .25))); if (q > .85) N.ask = nice(N.ask * .985); N.msgs.push(['c', q < .6 ? `${c}: „Das ist nicht ernst gemeint, oder? Wir wollen ${eur(N.seen)}.“` : `${c}: „Zu wenig. Bei ${eur(N.seen)} kommen wir ins Geschäft.“`]);
}
function bidPlayer(N, w, y) {
  const p = G.pl[N.p]; N.msgs.push(['m', `Du bietest ${eur(w)} pro Woche für ${y} ${y === 1 ? 'Jahr' : 'Jahre'}.`]); const q = w / (N.w * (1 + Math.abs(y - N.y) * .045));
  if (q >= 1 || (q > .95 && Math.random() < .5)) {
    if (N.own) { p.wage = w; p.ct = y; p.mor = Math.min(99, p.mor + 6); news('kader', `${pname(p)} verlängert um ${y} ${y === 1 ? 'Jahr' : 'Jahre'}.`); }
    else { const from = p.cl; if (N.fee) book('Transfers', -N.fee); news('markt', from >= 0 ? `${pname(p)} kommt für ${eur(N.fee)} von ${G.clubs[from].n}.` : `${pname(p)} kommt ablösefrei.`); movePlayer(p, G.me, w, y); p.mor = clamp(p.mor + 12, 50, 90); if (from >= 0) refill(from); if (G.press) G.press.neu = p.id; if (G.xi.includes(null)) cleanLineup(true); }
    N.st = 'done'; N.msgs.push(['p', `${pname(p)}: „Abgemacht. Ich freue mich!“`]); return;
  }
  N.pt -= q < .75 ? 2 : 1; if (N.pt <= 0) { N.st = 'dead'; cool(p.id, 5); if (N.own) p.mor = Math.max(5, p.mor - 8); N.msgs.push(['p', `${pname(p)}: „So kommen wir nicht zusammen.“`]); return; }
  N.wSeen = Math.round(Math.max(N.w, N.wSeen - (N.wSeen - N.w) * .5) / 50) * 50; N.msgs.push(['p', q < .75 ? `${pname(p)}: „Das ist deutlich zu wenig. ${eur(N.wSeen)} sollten es sein.“` : `${pname(p)}: „Fast. Mit ${eur(N.wSeen)} und ${N.y} ${N.y === 1 ? 'Jahr' : 'Jahren'} bin ich dabei.“`]);
}
function release(p) { const fee = p.wage * 8; book('Abfindungen', -fee); news('kader', `Vertrag mit ${pname(p)} aufgelöst (${eur(fee)} Abfindung).`); p.ct = 0; movePlayer(p, -1); }
function build(k, i) {
  const c = my(); if (c.build) return 'Es läuft schon ein Bauprojekt.'; const st = k === 's', lv = st ? c.stands[i] : c.fac[k], cost = st ? SCOST[lv + 1] : facCost(lv); if (lv >= (st ? 7 : 5)) return 'Schon voll ausgebaut.';
  if (cost > G.fin.bal) return 'Dafür reicht das Geld nicht.'; book('Bau', -cost); c.build = { k: st ? 's' + i : k, w: st ? SWEEK[lv + 1] : 4 + lv * 2, t: st ? SWEEK[lv + 1] : 4 + lv * 2 }; return null;
}
function makeYouth() { const k = my(), n = 2 + Math.ceil(k.fac.youth / 2); G.youth = []; for (let i = 0; i < n; i++) { const p = newPlayer(k.rep - 13 + k.fac.youth * 1.3 + gauss() * 4, pick(POS), rint(16, 18), -2); p.pot = clamp(str(p) + rnd(6, 16 + k.fac.youth * 2.2), 30, 95); p.wage = Math.round(wageFor(p) * .6 / 10) * 10; p.ct = 3; delete G.pl[p.id]; G.youth.push(p); } SQC = null; }
function signYouth(i) { if (mySquad().length >= 30) return 'Dein Kader ist voll (30 Spieler).'; const p = G.youth.splice(i, 1)[0]; p.cl = G.me; G.pl[p.id] = p; SQC = null; numberSquad(G.me); news('kader', `${pname(p)} (${p.age}) rückt aus der Jugend auf.`); return null; }

/* ---------- Saisonwechsel ---------- */
function endSeason() {
  const T = [0, 1, 2].map(l => table(l)), up = [], down = [];
  for (let l = 0; l < 2; l++) { down.push([l, T[l].slice(-3).map(q => q.id)]); up.push([l + 1, T[l + 1].slice(0, 3).map(q => q.id)]); }
  const moves = [...down.flatMap(([l, d]) => d.map(c => [c, l, l + 1])), ...up.flatMap(([l, u]) => u.map(c => [c, l, l - 1]))]; // gilt ab der neuen Saison
  each(() => {
    const k = my(), r = rankOf(G.me, T[k.lg]), l0 = k.lg, of = L => (L.find(([l]) => l === l0) || [0, []])[1];
    const E = { c: G.me, season: G.season, lg: l0, rank: r, tb: T[l0].map(q => [q.id, q.p, q.t, q.g]), up: of(up), down: of(down), goals: [], prize: 0, bonus: 0, champs: T.map(t => t[0].id), top: null, moves, cup: cupReached(G.me), cupWin: G.cup ? G.cup.win : null };
    E.prize = nice([9e6, 2.2e6, 420e3][l0] * (1.35 - r * .06)); book('Prämien', E.prize);
    if (G.fin.sp && G.fin.sp.z && r <= 6) { E.bonus = G.fin.sp.z; book('Sponsor', E.bonus); }
    for (const g of G.board.goals) { const s = goalState(g); E.goals.push([g.t, s.ok, s.now]); conf(s.ok ? g.w * 7 : -g.w * (g.k === 'rank' ? 6 + Math.max(0, r - g.v) * 1.2 : 4)); }
    const sc = G.lg[l0].flatMap(c => squad(c)).sort((a, b) => b.s.g - a.s.g)[0]; E.top = [pname(sc), sc.s.g, sc.cl];
    E.move = E.up.includes(G.me) ? 1 : E.down.includes(G.me) ? -1 : 0; conf(E.move > 0 ? 20 : E.move < 0 ? -12 : 0);
    G.hist.unshift({ s: G.season, c: G.me, lg: l0, r, p: T[l0][r - 1].p, cup: E.cup }); G.end = E;
    if (G.board.conf < 9) { G.sacked = true; G.jobs = shuffle(G.clubs.filter(c => !human(c.id) && c.lg >= Math.min(2, l0))).slice(0, 3).map(c => c.id); }
    if (G.ch) chSeason(E);
  });
  G.phaseEnd = true;
}
function newSeason() {
  for (const [c, a, b] of G.end.moves) { G.lg[a] = G.lg[a].filter(x => x !== c); G.lg[b].push(c); const q = G.clubs[c]; q.lg = b; q.fans = Math.round(q.fans * (b < a ? 1.22 : .84)); }
  G.phaseEnd = false; G.season++; G.md = 0; G.ded = null; if (G.deals) G.deals = []; each(() => { G.end = null; G.cool = {}; }); const left = [];
  for (const c of G.clubs) c.rep += ((c.lg === 0 ? 68.5 : c.lg === 1 ? 58.2 : 49) - c.rep) * .16 + gauss() * 1.1;
  for (const id in G.pl) {
    const p = G.pl[id]; p.age++; p.s = zeroStats(); p.yc = 0; p.sus = 0; p.fit = rint(92, 100); if (p.inj && p.inj.w < 7) p.inj = null; else if (p.inj) p.inj.w -= 6; if (p.age < 25) p.pot = clamp(p.pot + gauss() * 1.6, 20, 97);
    const retire = p.age > 33 && Math.random() < (p.age - 33) * .24;
    if (retire) { if (human(p.cl)) left.push([p, 1, p.cl]); delete G.pl[id]; continue; }
    if (p.cl < 0) { if (Math.random() < .4) delete G.pl[id]; continue; }
    if (--p.ct <= 0) { if (human(p.cl)) { left.push([p, 0, p.cl]); p.ct = 0; p.cl = -1; p.no = 0; } else if (Math.random() < .88 && str(p) > G.clubs[p.cl].rep - 9) { p.ct = rint(2, 4); p.wage = wageFor(p); } else { p.ct = 0; p.cl = -1; p.no = 0; } }
  }
  SQC = null; for (const c of G.clubs) { if (human(c.id)) continue; c.tac = Math.random() < .25 ? aiTac() : c.tac; if (Math.random() < .2) c.form = pick(FORM_KEYS); refill(c.id); if (cap(c) < c.fans && c.stands.some(l => l < 7)) { const i = c.stands.indexOf(Math.min(...c.stands)); c.stands[i]++; } }
  while (squads().free.length < 35) newPlayer(rnd(40, 66), pick(POS), rint(19, 32), -1).ct = 0;
  makeFixtures(); makeCup(); each(() => mySeason(left));
}
/* Saisonstart eines Trainers. left: [Spieler, Karriereende?, Verein] */
function mySeason(left) {
  for (const [p, r, c] of left) if (c === G.me) news('kader', r ? `${pname(p)} beendet mit ${p.age} die Karriere.` : `Vertrag ausgelaufen: ${pname(p)} verlässt den Verein ablösefrei.`);
  let fix = 0; while (mySquad().length < 16) { newPlayer(my().rep - 6 + gauss() * 3, SQUAD[fix % 22], rint(18, 22), G.me); fix++; } if (!mySquad().some(p => p.pos === 'TW')) { newPlayer(my().rep - 5, 'TW', 19, G.me); fix++; } if (fix) news('kader', `Dein Kader war zu klein: ${fix} Amateurspieler rücken auf.`);
  const c = my(); G.press = { ...newPress(), last: G.press ? G.press.last : [] }; G.fin.led = {}; G.fin.price = Math.round(G.fin.price * .4 + [28, 19, 12][c.lg] * .6); G.board.warn = 0; G.board.conf = clamp(G.board.conf, 35, 85); setGoals(); sponsorOffers(); makeYouth(); numberSquad(G.me); cleanLineup(true);
  news('verein', `Saison ${G.season} beginnt, ihr spielt in der ${['Ersten', 'Zweiten', 'Dritten'][c.lg]} Liga. Ziel: ${G.board.goals[0].t}.`);
}
function takeJob(c) { const end = G.phaseEnd, old = G.me; startJob(c); SQC = null; refill(old); if (end && !G.men) newSeason(); } // zu mehreren beginnt die Saison erst, wenn alle bereit sind
/* Ergänzt einen älteren Spielstand um alles, was später dazukam. Läuft die Saison schon, startet der Pokal mit engerem Zeitplan. */
function upgradeSave() {
  if (!G.press) G.press = { ...newPress(), at: G.md + 1 }; if (G.cup) return;
  if (G.phaseEnd || G.md > 24) { G.cup = null; return; }
  makeCup(G.md <= 3 ? CUPD : CUPD.map((_, i) => G.md + 1 + Math.floor(i * (32 - G.md) / 6)));
}
