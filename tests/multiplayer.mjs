// Zwei ganze Saisons mit vier Trainern, darunter Duelle, Entlassungen, Weggang und Rückkehr. Aufruf: node tests/multiplayer.mjs [Spieltage]
import { check, ev, summary } from './load.mjs';
import { DIGEST, table } from './table.mjs';

const days = Number(process.argv[2] || 40);
const players = [{ id: 0, name: 'Anna', club: 1 }, { id: 1, name: 'Ben', club: 2 }, { id: 2, name: 'Cem', club: 20 }, { id: 3, name: 'Dora', club: 38 }];
const T = await table(players, { sp: 6, limit: 0 }, { lag: 6 });
const S = T.session, t0 = Date.now();
let duels = 0, sacked = 0, played = 0;
await T.settle();
const bot = `ev("if (G.me >= 0) { autoLineup(); }"); s.touched(); if (G.fin.spo.length) await cmd("sponsor", 0); for (const o of G.offers) await cmd("accept", o.p); if (G.sacked) { for (const c of [...G.jobs]) if (!(await cmd("job", c)).err) break; } s.act("ready", true);`;
while (played < days) {
  const G = ev('G');
  if (played === 12 && T.peers.has(3)) await T.drop(3);
  if (played === 15 && !T.peers.has(3)) { await T.connect(3); check(S.join(3, 'Dora', null) === ''  && S.manager(S.index(3)).me === 38, 'Dora bekommt ihren Verein nach drei Spieltagen zurück'); await T.settle(); }
  sacked += S.active.filter((id) => S.manager(S.index(id)).sacked).length;
  if (S.phase === 'end') {
    check([...S.active].every((id) => { const m = S.manager(S.index(id)); return m.end && m.end.season === G.season && m.end.tb.length === 18; }), `Saison ${G.season}: Jeder hat seinen Abschluss`);
    await T.settle();
    const h = ev(DIGEST), all = await Promise.all([...T.peers.values()].map((p) => p.run(`return ev(${JSON.stringify(DIGEST)})`)));
    check(all.every((d) => d === h), 'Welt am Saisonende überall gleich');
  }
  const season = G.season, md = G.md;
  await Promise.all([...T.peers.values()].map((p) => p.run(bot)));
  if (G.sacked) { let c = G.jobs.find((j) => !ev(`human(${j})`)); S.request(0, 'job', [c]); }
  if (G.fin.spo.length) S.request(0, 'sponsor', [0]);
  S.request(0, 'ready', [true]);
  if (!(await T.wait(() => S.phase === 'live' || G.season !== season))) { check(false, `hängt an Tag ${md + 1}, Phase ${S.phase}, bereit ${[...S.ready]}`); break; }
  if (S.phase !== 'live') continue;
  if (S.live.length < S.active.length) duels++;
  for (const id of S.active) S.request(id, 'mskip', [true]);
  if (!(await T.wait(() => S.phase !== 'live'))) { check(false, 'Spieltag endet nicht'); break; }
  played++;
}
const G = ev('G');
await T.settle();
const h = ev(DIGEST), all = await Promise.all([...T.peers.values()].map((p) => p.run(`return ev(${JSON.stringify(DIGEST)})`)));
check(all.every((d) => d === h), 'Welt am Ende überall gleich');
check(G.lg.every((l) => l.length === 18) && new Set(G.lg.flat()).size === 54, 'Ligen vollständig');
check(ev('squads().every((q) => q.length >= 14 && q.length <= 32)'), 'Kader im Rahmen');
check(Object.values(G.pl).every((p) => p.a.every(Number.isFinite) && Number.isFinite(p.fit + p.mor)), 'Keine kaputten Werte');
check(new Set(G.humans.map((x) => x.c)).size === G.humans.length, 'Kein Verein doppelt vergeben');
const own = await Promise.all([...T.peers].map(async ([id, p]) => [id, await p.run('return [G.me, G.fin.bal, G.board.conf, G.news.length, G.hist.length]')]));
check(own.every(([id, v]) => { const m = S.manager(S.index(id)); return v[0] === m.me && Math.abs(v[1] - m.fin.bal) < 1 && Math.abs(v[2] - m.board.conf) < 0.01 && v[3] === m.news.length; }), 'Konto, Vorstand und Nachrichten stimmen bei jedem');
console.log(`${played} Spieltage, Saison ${G.season}, ${duels} Tage mit Duell, ${sacked} Entlassungen, ${Math.round(T.stats.bytes / 1024 / played)} KB je Spieltag für alle, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
await T.close();
summary();
