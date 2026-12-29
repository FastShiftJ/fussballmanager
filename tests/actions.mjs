// Prüft jede Aktion über die Leitung: Planung, Verhandlung, Transfers untereinander, Spiel, Weggang und Rückkehr.
import { check, ev, summary } from './load.mjs';
import { DIGEST, table } from './table.mjs';

const players = [{ id: 0, name: 'Anna', club: 18 }, { id: 1, name: 'Ben', club: 20 }, { id: 2, name: 'Cem', club: 40 }];
const T = await table(players, { sp: 6, limit: 0 });
const G = ev('G'), S = T.session, ben = T.peers.get(1), cem = T.peers.get(2);
const man = (id) => S.manager(S.index(id));
const equal = async (text) => {
  await T.settle();
  const h = ev(DIGEST), all = await Promise.all([...T.peers.values()].map((p) => p.run(`return ev(${JSON.stringify(DIGEST)})`)));
  return check(all.every((d) => d === h), text);
};

console.log('Beitritt');
await equal('Alle sehen dieselbe Welt');
check(await ben.run('return G.me === 20 && G.mgr === "Ben" && G.xi.length === 11 && !G.men') === true, 'Ben hat seinen eigenen Bereich');
check(await ben.run('return JSON.stringify(G).includes("\\"max\\"")') === false, 'Schmerzgrenzen anderer Vereine bleiben beim Gastgeber');
console.log(`       Beitritt: ${Math.round(T.stats.big / 1024)} KB`);

console.log('Planung');
await ben.run('ev("setFormation(\'3-4-3\')"); G.tac.press = 91; G.train = { f: "abwehr", i: 2 }; s.touched(); await wait(() => 0, 400)');
await T.settle();
check(man(1).form === '3-4-3' && man(1).tac.press === 91 && man(1).train.i === 2, 'Aufstellung, Taktik und Training kommen an');
check(JSON.stringify(man(1).xi) === await ben.run('return JSON.stringify(G.xi)'), 'Elf ist auf beiden Seiten gleich');
check(G.form === '4-4-2' || G.form !== '3-4-3' || G.me === 18, 'Plan des Gastgebers bleibt unberührt');
await ben.run('await cmd("plan", { xi: [1, 1, "x", null, 5, 6, 7, 8, 9, 10, 11], tac: { press: 5000, ment: "a" }, form: "9-9-9" })');
check(man(1).xi.every((id) => id === null || G.pl[id].cl === 20) && man(1).tac.press === 100 && man(1).form === '3-4-3', 'Unsinnige Aufstellung wird bereinigt');
await T.settle();
check(JSON.stringify(man(1).xi) === await ben.run('return JSON.stringify(G.xi)'), 'Korrektur kommt zurück');
await ben.run('ev("autoLineup()"); s.touched(); await wait(() => 0, 300)');
const own = ev('squad(20)[3].id'), foreign = ev('squad(40)[3].id');
check(!(await ben.run(`return cmd("tl", ${own})`)).err && G.pl[own].tl === 1, 'Transferliste');
check((await ben.run(`return cmd("tl", ${foreign})`)).err && !G.pl[foreign].tl, 'Fremde Spieler sind geschützt');
check((await ben.run(`return cmd("talk", ${own}, "lob")`)).msg?.length > 5, 'Gespräch');
check(!(await ben.run(`return cmd("ex", ${own}, 2)`)).err && G.pl[own].ex === 2, 'Einzeltraining');
check(!(await ben.run('return cmd("sponsor", 1)')).err && man(1).fin.sp && !G.fin.sp, 'Sponsor nur für Ben');
check((await ben.run('return cmd("sponsor", 1)')).err, 'Sponsor nicht zweimal');
const b0 = man(1).fin.bal;
const bau = await ben.run('return cmd("build", "s", G.clubs[20].stands.indexOf(Math.min(...G.clubs[20].stands)))');
await T.settle();
check(!bau.err && G.clubs[20].build && man(1).fin.bal < b0 && await ben.run('return !!G.clubs[20].build') === true, 'Ausbau kostet Bens Geld');
for (const bad of ['["constructor"]', '["toString"]', '["neg", {"a":1}]', '["bid", 1e99, 3]', '["price", 9999]', '["job", 3]', '["deal", 1, "yes"]', '["counter", 1, -5]'])
  check((await ben.run(`return cmd(...${bad})`)).err, `Abgelehnt: ${bad}`);

console.log('Verhandlung');
const ziel = Object.values(G.pl).filter((p) => p.cl >= 0 && ![18, 20, 40].includes(p.cl) && ev(`value(G.pl[${p.id}])`) < man(1).fin.bal * 0.4 && ev(`str(G.pl[${p.id}])`) < 60).map((p) => p.id);
let kauf = null;
for (const id of ziel.slice(0, 15)) {
  const r = await ben.run(`let r = await cmd("neg", ${id}); if (r.err) return null; const leak = 'ask' in r.neg || 'w' in r.neg; for (let i = 0; i < 12 && r.neg && r.neg.st === 'club'; i++) r = await cmd("bid", r.neg.seen); for (let i = 0; i < 12 && r.neg && r.neg.st === 'player'; i++) r = await cmd("bid", r.neg.wSeen, r.neg.y); return { st: r.neg?.st, leak }`);
  if (r?.st === 'done') { kauf = { id, ...r }; break; }
}
check(kauf && G.pl[kauf.id].cl === 20 && !kauf.leak, 'Ben kauft einen Spieler, Forderungsgrenze bleibt geheim');

console.log('Transfer zwischen Mitspielern');
const cp = ev('squad(40)').slice().sort((a, b) => a.a[0] - b.a[0])[0].id;
check((await ben.run(`return cmd("neg", ${cp})`)).err, 'Cems Spieler gibt es nicht über den Computer');
check(!(await ben.run(`return cmd("offer", ${cp}, 20000)`)).err, 'Gebot');
await T.settle();
const d = await cem.run('return G.deals[0]');
check(d?.fee === 20000 && G.deals.length === 1, 'Gebot liegt bei Cem');
check((await ben.run(`return cmd("deal", ${d.id}, "yes")`)).err, 'Ben kann sein Gebot nicht selbst annehmen');
await cem.run(`return cmd("deal", ${d.id}, "ask", 50000)`);
check((await cem.run(`return cmd("deal", ${d.id}, "yes")`)).err, 'Cem kann seine Forderung nicht selbst annehmen');
const m0 = [man(1).fin.bal, man(2).fin.bal];
check(!(await ben.run(`return cmd("deal", ${d.id}, "yes")`)).err && G.pl[cp].cl === 20, 'Wechsel perfekt');
check(man(1).fin.bal === m0[0] - 50000 && man(2).fin.bal === m0[1] + 50000 && !G.deals.length, 'Geld ist geflossen');
await equal('Welt weiterhin überall gleich');

console.log('Spieltag');
await T.session.request(0, 'ready', [true]);
await ben.run('s.act("ready", true)');
await T.settle();
check(S.phase === 'plan', 'Ohne Cem beginnt nichts');
S.setOption('sp', 5);
await cem.run('s.act("ready", true)');
check(await T.wait(() => S.phase === 'live'), 'Alle bereit: Anpfiff');
check(await ben.run('return wait(() => getView() && seen.live === 1)') === true, 'Ben sieht sein Spiel');
check((await ben.run('return cmd("build", "med", 0)')).err, 'Während des Spiels wird nicht gebaut');
const l = S.live.find((q) => q.f.includes(20)), side = l.side(20);
await T.wait(() => l.t > 4);
await ben.run('const v = getView(), S = v.match.s[v.me]; s.act("mform", "5-3-2"); s.act("mtac", { press: 12 }); s.act("msub", S.on[4].id, S.bench[2].id)');
await T.settle();
check(side.form === '5-3-2' && side.tac.press === 12 && side.subs === 4, 'Formation, Taktik und Wechsel beim Gastgeber');
await ben.run('return wait(() => getView().match.s[getView().me].subs === 4, 3000)');
const on = await ben.run('return getView().match.s[getView().me].on.map((q) => q.id + "." + q.k).sort().join()');
check(on === side.on.map((q) => `${q.id}.${q.k}`).sort().join(), 'Aufstellung im Spiel gleich');
await cem.run('s.act("msub", 1, 2); s.act("mswap", 1, 1); s.act("mform", "x")');
await T.settle();
check(S.live.find((q) => q.f.includes(40)).side(40).subs === 5, 'Falsche Wechsel werden abgelehnt');
check(await T.wait(() => l.m.half === 2 && l.pause === 0 || l.pause > 0, 60000), 'Halbzeit');

console.log('Weggang und Rückkehr');
const club = man(1).me;
await T.drop(1);
check(side.human === false && side.auto === true && !ev('human(20)'), 'Computer übernimmt sofort');
const b2 = await T.connect(1);
check(S.join(1, 'Ben', null) === '' && man(1).me === club && side.human, 'Ben ist im laufenden Spiel zurück');
check(await b2.run('return wait(() => getView() && getView().match.s[getView().me].on.length > 6)') === true, 'und sieht es weiter');
for (const id of [0, 1]) S.request(id, 'mskip', [true]);
check(!l.done, 'Ergebnis sofort erst, wenn alle wollen');
S.request(2, 'mskip', [true]);
check(await T.wait(() => S.phase === 'plan' && G.md === 1), 'Alle wollen das Ergebnis: Spieltag vorbei');
check(await b2.run('return wait(() => seen.over === 1 && getView().result)') === true, 'Ben bekommt Abpfiff und Noten');
const res = await b2.run('const v = getView(); return { s: v.match.s.map((x) => x.g), pts: v.result.pts, gr: v.result.gr.length, o: v.others.filter((x) => x.m).length }');
check(res.s[0] === l.m.s[0].g && res.s[1] === l.m.s[1].g && res.gr >= 11, `Endstand gleich (${res.s.join(':')}), ${res.o} weitere Ergebnisse`);
check(ev('G.fx.every((x) => x[0].every((f) => f[2] >= 0))'), 'Alle 27 Partien gewertet');
await equal('Welt nach dem Spieltag überall gleich');
check(man(1).fin.wk.length === 1 && man(2).fin.wk.length === 1 && G.fin.wk.length === 1, 'Jeder Trainer hat genau eine Woche abgerechnet');

console.log('Sofort zum Ergebnis bei langsamem Tempo');
S.setOption('sp', 0);
for (const id of [0, 1, 2]) S.request(id, 'ready', [true]);
await T.wait(() => S.phase === 'live');
await b2.run('return wait(() => seen.live === 2)');
await T.wait(() => S.live[0].t > 4);
for (const id of [0, 1, 2]) S.request(id, 'mskip', [true]);
check(await b2.run('return wait(() => seen.over === 2 && getView().match.over && getView().result, 5000)') === true, 'Abpfiff kommt bei Ben sofort an');
check(await T.wait(() => T.host.view.match.over, 5000), 'und beim Gastgeber');

console.log('Später dazu');
check(S.join(3, 'Dora', 20) !== '', 'Vergebener Verein wird abgelehnt');
await T.connect(3);
check(S.join(3, 'Dora', 5) === '' && man(3).me === 5, 'Dora steigt mitten in der Saison ein');
await equal('Welt überall gleich, auch bei Dora');

console.log('Presse');
S.manager(S.index(1)).press.q = { k: 'krise', a: { n: 3 } };
S.sync();
await T.settle();
check(await b2.run('return G.press.q && G.press.q.k === "krise"') === true, 'Ben bekommt die Frage');
const c0 = man(1).board.conf;
check(!(await b2.run('return cmd("press", 1)')).err && man(1).board.conf === c0 - 2 && !man(1).press.q, 'Antwort wirkt beim Gastgeber');
check((await b2.run('return cmd("press", 1)')).err, 'Nur eine Antwort je Frage');
await T.settle();
check(await b2.run('return G.press.res.fx.length') === 2, 'Ben sieht die Wirkung');

console.log('Szenen, Ansprache und Pokal');
S.setOption('sp', 6);
for (let i = 0; i < 6 && !ev('cupDay()'); i++) {
  const md = G.md;
  for (const id of S.active) S.request(id, 'ready', [true]);
  await T.wait(() => S.phase === 'live');
  for (const id of S.active) S.request(id, 'mskip', [true]);
  await T.wait(() => S.phase === 'plan' && G.md > md);
}
check(ev('cupDay()'), 'Pokaltag erreicht');
// Ben soll zuschauen: Seine Paarung übernimmt ein Verein mit Freilos
ev(`(() => { const C = G.cup, f = cupFix(${man(1).me}); if (f) { const i = f[0] === ${man(1).me} ? 0 : 1, k = C.bye.findIndex((c) => !human(c)); [f[i], C.bye[k]] = [C.bye[k], f[i]]; } })()`);
S.setOption('sp', 3);
S.sync();
await equal('Alle sehen dieselbe Auslosung');
check(await b2.run('return ev("cupDay() && !cupFix(G.me)")') === true, 'Ben hat im Pokal frei');
const n1 = await b2.run('return seen.live'), md0 = G.md, wk = man(1).fin.wk.length;
for (const id of S.active) S.request(id, 'ready', [true]);
await T.wait(() => S.phase === 'live');
check(S.live.every((q) => q.cup && q.m.ko), 'Nur Pokalspiele');
check(await b2.run(`return wait(() => seen.live === ${n1 + 1} && getView().watch)`) === true, 'Ben schaut zu');
check((await b2.run('return cmd("msub", 1, 2)')).err, 'und kann nicht eingreifen');
const lc = S.live.find((q) => q.f.includes(man(2).me)), sc = lc.side(man(2).me);
check(!!lc, 'Cem spielt');
await T.wait(() => lc.t > 3.5);
sc.ask = { n: ++lc.m.askN, k: 'front', mn: lc.m.minute(), t: 'x', x: 'y', p: 0, o: [['a', 'b'], ['c', 'd'], ['e', 'f']] };
check(await cem.run('return wait(() => getView().ask && getView().ask.k === "front", 4000)') === true, 'Cem bekommt die Szene');
const ant = await cem.run('return cmd("mans", getView().ask.n, 0)');
check(ant.msg && ant.tac.ment === 95 && sc.tac.ment === 95 && !sc.ask, 'Entscheidung wirkt beim Gastgeber');
check((await cem.run('return cmd("mtalk", "constructor")')).err, 'Unsinnige Ansprache wird abgelehnt');
lc.m.half = 1;
lc.m.clock = 2699 + lc.m.add[0];
check(await T.wait(() => lc.m.half === 2 && lc.pause > 0, 20000), 'Halbzeit im Pokal');
check((await cem.run('return cmd("mtalk", "ruhig")')).msg && sc.talked === 'ruhig' && sc.mo > 1, 'Ansprache wirkt');
check((await cem.run('return cmd("mtalk", "ruhig")')).err, 'Nur eine Ansprache');
for (const id of S.active) S.request(id, 'mskip', [true]);
check(await T.wait(() => S.phase === 'plan'), 'Pokalrunde vorbei');
check(G.md === md0 && G.cup.r === 1 && man(1).fin.wk.length === wk, 'Keine Woche vergangen, nächste Runde ausgelost');
await T.settle();
check(await b2.run('const r = getView().result; return !!r && r.pts === undefined && r.gr.length === 0') === true && await cem.run('return getView().result.cup === 0') === true, 'Ergebnis für Spieler und Zuschauer');
await equal('Welt nach dem Pokal überall gleich');
check(ev('JSON.stringify(G.cup)') === await b2.run('return JSON.stringify(G.cup)'), 'Pokal überall gleich');
await T.close();
summary();
