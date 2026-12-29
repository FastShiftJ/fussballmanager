// Mehrspieler in echten Browsern über den lokalen Vermittler. Vorher in einem zweiten Fenster: npm run dev
// Braucht Playwright (npm install --no-save playwright). Aufruf: node tests/browser.mjs <Teil> [Adresse]
// Teile: ws · http · poll · stumm · vier · tab · handy · pokal
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');

const part = process.argv[2] || 'ws', base = process.argv[3] || 'http://localhost:8787', shots = process.env.SHOTS;
let bad = 0;
const check = (ok, text) => { console.log(`[${part}] ${ok ? 'ok    ' : 'FEHLER'} ${text}`); if (!ok) { bad++; process.exitCode = 1; } return ok; };
const browser = await chromium.launch();
const errors = [], pages = [];

/** Öffnet einen Teilnehmer. net: ws | http (WebSocket gesperrt) | poll (auch Dauerverbindung gesperrt) | stumm (WebSocket antwortet nie) */
async function open(name, net = 'ws', { url = '', ...ctx } = {}) {
  const c = await browser.newContext({ viewport: { width: 1200, height: 850 }, ...ctx }), p = await c.newPage();
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message} ${(e.stack || '').split('\n')[1] || ''}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|fonts\.g/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  await p.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
  if (net === 'http' || net === 'poll') await p.addInitScript(() => { window.WebSocket = class { constructor() { throw new Error('gesperrt'); } }; });
  if (net === 'stumm') await p.addInitScript(() => { window.WebSocket = class { constructor() { this.readyState = 0; } send() {} close() {} }; });
  if (net === 'poll') await p.route('**/h/stream*', (r) => r.abort());
  await p.goto(url || `${base}/?test`);
  await p.waitForFunction(() => window.__fm?.net);
  p.label = name;
  pages.push(p);
  return p;
}
const go = (p, s) => p.click(`[data-do="${s}"]`, { timeout: 8000 });
const until = (p, f, a, ms = 20000) => p.waitForFunction(f, a, { timeout: ms }).then(() => true, () => false);
const shot = (p, n) => shots && p.screenshot({ path: `${shots}/mp-${part}-${n}.png` });
async function host(name, net) {
  const p = await open(name, net);
  await go(p, 'mp');
  await p.fill('#mpname', name);
  await go(p, 'mphost');
  if (!check(await until(p, () => __fm.net.role === 'host'), `${name} erstellt einen Raum`)) throw new Error('kein Raum');
  return p;
}
async function guest(name, net, h, ctx) {
  const link = await h.evaluate(() => __fm.net.link);
  const p = await open(name, net, { url: `${link}&test`, ...ctx });
  check(await until(p, () => __fm.net.role === 'client' && __fm.net.players.length > 1), `${name} ist über den Link im Raum`);
  await p.fill('#mpname', name);
  await until(p, (n) => __fm.net.players.some((q) => q.name === n && q.id === __fm.net.id), name);
  return p;
}
const club = async (p, i) => { await go(p, `mplg:${Math.floor(i / 18)}`); await go(p, `mpclub:${i}`); return until(p, (c) => __fm.net.players.find((q) => q.id === __fm.net.id).club === c, i); };
const live = (p) => until(p, () => __fm.live?.mp);
const digest = (p) => p.evaluate(() => { const G = __fm.G, r = (v) => Math.round(v * 10); return JSON.stringify([G.season, G.md, G.fx, G.humans, Object.values(G.pl).map((q) => [q.id, q.cl, q.a.map(r), r(q.fit), r(q.mor), q.wage, q.s.g])]); });
const same = async (list, text) => { await new Promise((r) => { setTimeout(r, 700); }); const d = await Promise.all(list.map(digest)); check(d.every((x) => x === d[0]), text); };
const ready = (p) => p.locator('header [data-do="ready"]').click();
const fast = async (h) => h.locator('#spd').fill('6');

async function pair(nets) {
  const h = await host('Anna', nets[0]), g = await guest('Ben', nets[1], h);
  const recv = (p) => p.evaluate(() => __fm.net.room.socket.receiving);
  console.log(`[${part}] Verbindung: ${await recv(h)} / ${await recv(g)}`);
  return [h, g, await recv(h), await recv(g)];
}
/** Eine Runde mit Aktionen in beide Richtungen. */
async function round(h, g) {
  check(await club(h, 20) && await club(g, 22), 'Beide wählen einen Verein');
  await go(g, 'mpclub:20').catch(() => {});
  check(await g.evaluate(() => __fm.net.players.find((q) => q.id === __fm.net.id).club) === 22, 'Vergebener Verein bleibt gesperrt');
  await shot(h, 'lobby');
  await until(h, () => __fm.net.canStart);
  await go(h, 'mpstart');
  check(await until(g, () => __fm.G?.me === 22), 'Liga läuft bei beiden');
  await same([h, g], 'Gleiche Welt');
  // Planung über die Oberfläche
  await g.evaluate(() => __fm.A.go('team', 'taktik'));
  await go(g, 'preset:Konter');
  await g.evaluate(() => __fm.A.go('team', 'auf'));
  await go(g, 'form:3-5-2');
  check(await until(h, () => __fm.G.men[1].form === '3-5-2' && __fm.G.men[1].tac.press === 35), 'Bens Aufstellung und Taktik beim Gastgeber');
  await g.evaluate(() => __fm.A.go('verein', 'geld'));
  await go(g, 'sponsor:0');
  check(await until(g, () => __fm.G.fin.sp) && await h.evaluate(() => !__fm.G.fin.sp), 'Ben wählt einen Sponsor');
  await g.evaluate(() => __fm.A.go('verein', 'stadion'));
  const b = g.locator('[data-do^="build:"]:not([disabled])').first();
  if (await b.count()) { await b.click(); check(await until(h, () => __fm.G.clubs[22].build), 'Ben baut aus'); }
  // Gebot vom Gastgeber an Ben
  const pid = await h.evaluate(() => Object.values(__fm.G.pl).filter((q) => q.cl === 22).sort((x, y) => x.wage - y.wage)[0].id);
  await h.evaluate((id) => __fm.A.player(id), pid);
  await h.fill('#ofr', '12000');
  await go(h, `offer:${pid}`);
  check(await until(g, () => __fm.G.deals.length === 1), 'Gebot erreicht Ben');
  await g.evaluate(() => __fm.A.go('markt', 'angebote'));
  await shot(g, 'gebot');
  await g.locator('[data-do^="deal:"][data-do$=":yes"]').click();
  await go(g, 'yes');
  check(await until(h, (id) => __fm.G.pl[id].cl === 20, pid), 'Ben verkauft, Spieler ist beim Gastgeber');
  await same([h, g], 'Immer noch gleiche Welt');
  // Tippen darf nichts auslösen und nicht unterbrochen werden
  await g.evaluate(() => __fm.A.go('markt', 'suche'));
  await g.click('#f-q');
  await g.keyboard.type('a b');
  await ready(h);
  await g.waitForTimeout(500);
  check(await g.evaluate(() => document.activeElement.id === 'f-q' && document.activeElement.value === 'a b' && __fm.net.stand.ready.length === 1), 'Eingabe bleibt ungestört');
  await g.evaluate(() => __fm.A.go('home'));
  await shot(g, 'zentrale');
  await ready(g);
  check(await live(h) && await live(g), 'Beide bereit: Anpfiff bei beiden');
  await h.locator('#spd').fill('3');
  check(await until(g, () => __fm.live.v.seg && __fm.net.stand.sp === 3), 'Ben sieht Bewegung und das neue Tempo');
  await g.waitForTimeout(2500);
  await shot(g, 'spiel');
  const steady = await g.evaluate(() => new Promise((done) => {
    // Größter Sprung einer Figur zwischen zwei Bildern in Metern, gemessen über 4 Sekunden
    let max = 0, n = 0; const v = __fm.live.v, was = new Map(), t0 = performance.now();
    const f = () => { n++; for (const [m, q] of v.pos) { const w = was.get(m); if (w) max = Math.max(max, Math.hypot(q.x - w[0], q.y - w[1])); was.set(m, [q.x, q.y]); } if (performance.now() - t0 < 4000) requestAnimationFrame(f); else done([max, n / 4]); };
    f();
  }));
  console.log(`[${part}] größter Sprung ${steady[0].toFixed(1)} m, ${steady[1].toFixed(0)} Bilder/s, Rückstand ${(await g.evaluate(() => __fm.live.feed.clock.delay)).toFixed(2)} s`);
  await go(g, 'lt:wechsel');
  const ids = await g.evaluate(() => { const v = __fm.live, S = v.m.s[v.me]; return [S.on[5].id, S.bench[2].id]; });
  await go(g, `lp:o:${ids[0]}`);
  await go(g, `lp:b:${ids[1]}`);
  check(await until(g, (id) => { const v = __fm.live, S = v.m.s[v.me]; return S.subs === 4 && S.on.some((q) => q.id === id); }, ids[1]), 'Ben wechselt aus');
  await go(g, 'lt:taktik');
  await go(g, 'lpre:Ballbesitz');
  check(await until(h, () => __fm.net.session.live.some((l) => l.side(22)?.tac.tempo === 32)), 'Bens Taktik wirkt beim Gastgeber');
  // Menü und Leertaste halten das gemeinsame Spiel nicht an
  const c0 = await h.evaluate(() => __fm.net.session.live[0].t);
  await g.keyboard.press('Space');
  await g.waitForTimeout(600);
  check(await h.evaluate((t) => __fm.net.session.live[0].t > t + 0.3, c0), 'Spiel läuft weiter');
  await fast(h);
  check(await until(g, () => __fm.live.msg === 'ht', null, 40000), 'Halbzeit bei Ben');
  await shot(g, 'halbzeit');
  await until(h, () => __fm.live.msg === 'ht');
  await go(g, 'mgo');
  await go(h, 'mgo');
  check(await until(g, () => __fm.live.ended && __fm.live.feed.result, null, 60000), 'Abpfiff und Ergebnis bei Ben');
  await until(h, () => __fm.live.ended && __fm.live.feed.result);
  const score = await g.evaluate(() => [__fm.live.m.s.map((s) => s.g).join(':'), document.querySelector('#sc').textContent, [__fm.G.lastRes.x, __fm.G.lastRes.y].join(':')]);
  check(score[0] === score[1] && score[0] === score[2], `Anzeige, Spiel und Tabelle zeigen ${score[0]}`);
  await go(g, 'done');
  await shot(g, 'noten');
  await go(g, 'close');
  await go(h, 'done');
  await go(h, 'close');
  await same([h, g], 'Gleiche Welt nach dem Spieltag');
  const saved = await Promise.all([h, g].map((p) => p.evaluate(() => Object.keys(localStorage).filter((k) => /slot|meta/.test(k)).length)));
  check(saved[0] + saved[1] === 0, 'Nichts gespeichert');
}

try {
  if (part === 'ws') {
    const [h, g, a, b] = await pair(['ws', 'ws']);
    check(a === 'ws' && b === 'ws', 'Beide über WebSocket');
    await round(h, g);
    // Verlassen und Rückkehr
    await g.goto('about:blank');
    check(await until(h, () => __fm.G.humans.length === 1), 'Verlassen wird erkannt');
    await g.goBack();
    check(await until(g, () => window.__fm?.G?.me === 22), 'Rückkehr nach Neuladen: gleicher Verein, ohne Klick');
    await g.reload();
    check(await until(g, () => window.__fm?.G?.me === 22), 'ebenso nach Neuladen');
    await go(h, 'go:mehr');
    await shot(h, 'raum');
    await go(h, 'mpleave');
    await go(h, 'yes');
    check(await until(g, () => !__fm.net.session && /Gastgeber hat den Raum verlassen/.test(document.body.textContent)), 'Gastgeber geht: Ende für alle mit Hinweis');
    check(await h.evaluate(() => !!document.querySelector('[data-do="new:1"]')), 'Gastgeber ist wieder am Start');
  } else if (part === 'http') {
    const [h, g, a, b] = await pair(['http', 'http']);
    check(a === 'stream' && b === 'stream', 'Beide über HTTP-Dauerverbindung');
    await round(h, g);
  } else if (part === 'poll') {
    const [h, g] = await pair(['ws', 'poll']);
    check(await until(g, () => __fm.net.room.socket.receiving === 'poll'), 'Ben über Abfragen');
    await round(h, g);
  } else if (part === 'stumm') {
    const t = Date.now(), h = await host('Anna', 'stumm');
    check(await h.evaluate(() => __fm.net.room.socket.mode) === 'http' && Date.now() - t > 4000, `Stummer WebSocket: Wechsel auf HTTP nach ${((Date.now() - t) / 1000).toFixed(1)} s`);
    const x = await open('Egon');
    await go(x, 'mp');
    await x.fill('#mpcode', 'zz9');
    check(await x.isDisabled('#mpjoin'), 'Beitritt erst mit vier Zeichen');
    await x.fill('#mpcode', 'zz9z');
    await go(x, 'mpjoin');
    check(await until(x, () => /Raum nicht gefunden/.test(document.body.textContent)), 'Falscher Code: verständlicher Hinweis');
    // Andere Version
    await x.route('**/js/net/codec.js', async (r) => { const q = await r.fetch(); await r.fulfill({ response: q, body: (await q.text()).replace(/PROTOCOL = \d+/, 'PROTOCOL = 999') }); });
    await x.goto(`${await h.evaluate(() => __fm.net.link)}&test`);
    check(await until(x, () => /Spielversionen unterscheiden sich/.test(document.body.textContent)), 'Andere Version wird abgewiesen');
    await h.waitForTimeout(1500);
    check(await h.evaluate(() => __fm.net.players.length) === 1, 'und belegt keinen Platz');
    // Lobby: Tabwechsel trennt nicht
    const g = await guest('Ben', 'ws', h);
    await h.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await h.waitForTimeout(22000);
    check(await g.evaluate(() => __fm.net.role) === 'client' && await h.evaluate(() => __fm.net.role) === 'host', 'Tabwechsel in der Lobby trennt nicht');
  } else if (part === 'vier') {
    const h = await host('Anna', 'ws'), a = await guest('Ben', 'http', h), b = await guest('Cem', 'ws', h), c = await guest('Cem', 'poll', h);
    check(await until(h, () => __fm.net.players.map((p) => p.name).join() === 'Anna,Ben,Cem,Cem 2'), 'Vier im Raum, gleiche Namen unterscheidbar');
    const x = await open('Fünf', 'ws', { url: `${await h.evaluate(() => __fm.net.link)}&test` });
    check(await until(x, () => /Raum ist voll/.test(document.body.textContent)), 'Der Fünfte bekommt „Raum ist voll“');
    await shot(x, 'voll');
    const y = await open('Sechs', 'http', { url: `${await h.evaluate(() => __fm.net.link)}&test` });
    check(await until(y, () => /Raum ist voll/.test(document.body.textContent)), 'auch über HTTP');
    const all = [h, a, b, c];
    for (const [p, i] of [[h, 0], [a, 1], [b, 18], [c, 53]]) check(await club(p, i), `Verein ${i} gewählt`);
    await shot(h, 'lobby');
    await until(h, () => __fm.net.canStart);
    await go(h, 'mpstart');
    check((await Promise.all(all.map((p) => until(p, () => __fm.G?.humans?.length === 4)))).every(Boolean), 'Alle vier in der Liga');
    await same(all, 'Gleiche Welt bei allen vier');
    await shot(b, 'zentrale');
    for (const p of [h, a, b]) await ready(p);
    await h.waitForTimeout(800);
    check(await h.evaluate(() => __fm.net.stand.phase) === 'plan', 'Drei bereit: Es wird gewartet');
    await ready(c);
    check((await Promise.all(all.map(live))).every(Boolean), 'Alle sehen ihr Spiel');
    await b.context().close();
    check(await until(h, () => __fm.G.humans.length === 3), 'Weggang mitten im Spiel wird erkannt');
    for (const p of [h, a, c]) await go(p, 'mskip');
    check((await Promise.all([h, a, c].map((p) => until(p, () => __fm.live.ended && __fm.live.feed.result)))).every(Boolean), 'Alle wollen das Ergebnis sofort');
    for (const p of [h, a, c]) { await go(p, 'done'); await go(p, 'close'); }
    await same([h, a, c], 'Gleiche Welt nach dem Spieltag');
    await go(h, 'go:mehr');
    await go(h, 'mpkick:1');
    await go(h, 'yes');
    check(await until(a, () => !__fm.net.session) && await until(h, () => __fm.G.humans.length === 2), 'Gastgeber entfernt jemanden');
    // Später dazu: neuer Platz ist frei
    const d = await guest('Dora', 'ws', h);
    check(await club(d, 30), 'Dora wählt einen freien Verein');
    await go(d, 'mpenter');
    check(await until(d, () => __fm.G?.me === 30), 'und steigt in die laufende Liga ein');
  } else if (part === 'tab') {
    const [h, g] = await pair(['ws', 'http']);
    await club(h, 0); await club(g, 1);
    await go(h, 'mplim:1');
    await until(h, () => __fm.net.canStart);
    await go(h, 'mpstart');
    await until(g, () => __fm.G?.me === 1);
    check(await until(g, () => /0:[0-5]\d/.test(document.querySelector('#mpleft')?.textContent || '')), 'Bedenkzeit läuft sichtbar');
    const hide = (p, v) => p.evaluate((x) => { Object.defineProperty(document, 'hidden', { value: x, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
    await go(h, 'force');
    check(await live(g), 'Gastgeber startet ohne Warten');
    await hide(g, true); await g.waitForTimeout(2500); await hide(g, false); await g.waitForTimeout(500);
    check(await g.evaluate(() => !!__fm.net.session), 'Kurzer Tabwechsel im Spiel schadet nicht');
    await hide(g, true);
    check(await until(h, () => __fm.G.humans.length === 1, null, 26000), 'Langer Tabwechsel im Spiel trennt');
    await hide(g, false);
    check(await until(g, () => /zu lange in einem anderen Tab/.test(document.body.textContent)), 'mit Erklärung');
    await shot(g, 'getrennt');
    await go(g, 'mpjoin');
    check(await until(g, () => __fm.live?.mp && __fm.G.me === 1), 'Wiedereinstieg mitten im Spiel, gleicher Verein');
    // Abriss beim Gastgeber: Raum neu öffnen
    await h.evaluate(() => __fm.net.room.socket.ws.onclose());
    check(await until(h, () => __fm.G.humans.length === 1 && !__fm.net.open), 'Abriss: Liga läuft beim Gastgeber weiter');
    await go(h, 'mskip');
    await until(h, () => __fm.live?.ended && __fm.live.feed.result);
    await go(h, 'done');
    if (await h.locator('dialog [data-do="close"]').count()) await go(h, 'close');
    await go(h, 'go:mehr');
    const code = await h.evaluate(() => __fm.net.lastCode);
    await h.waitForTimeout(800);
    await go(h, 'mpreopen');
    check(await until(h, () => __fm.net.open) && await h.evaluate(() => __fm.net.code) === code, 'Raum unter gleichem Code wieder offen');
    await until(g, () => !__fm.net.role);
    await go(g, 'mpjoin');
    check(await until(g, () => __fm.G?.me === 1 && __fm.net.session), 'Ben ist wieder dabei');
  } else if (part === 'handy') {
    const h = await host('Anna', 'ws'), g = await guest('Ben', 'ws', h, { ...devices['iPhone 13'], viewport: { width: 375, height: 667 } });
    const wide = async (n) => { check(await g.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Nichts ragt heraus: ${n}`); await shot(g, n); };
    await wide('lobby');
    await club(h, 20); await club(g, 21);
    await until(h, () => __fm.net.canStart);
    await go(h, 'mpstart');
    await until(g, () => __fm.G?.me === 21);
    await wide('zentrale');
    for (const [v, s] of [['mehr', 'raum'], ['markt', 'angebote'], ['liga', 'tab'], ['team', 'auf']]) { await g.evaluate(([x, y]) => __fm.A.go(x, y), [v, s]); await wide(v); }
    // Aufstellung mit dem Finger
    await g.locator('[data-tok="xi:2"]').tap(); await g.locator('[data-tok="xi:6"]').tap();
    check(await until(h, (a) => __fm.G.men[1].xi.join() === a, await g.evaluate(() => __fm.G.xi.join())), 'Getauschte Spieler beim Gastgeber');
    await ready(h); await g.locator('header [data-do="ready"]').tap();
    await live(g);
    await g.waitForTimeout(5500);
    await wide('spiel');
    await go(g, 'lt:wechsel');
    await wide('wechsel');
  } else if (part === 'pokal') {
    // Pokaltag: Anna spielt, Ben hat frei und schaut auf dem Handy zu
    const h = await host('Anna', 'ws'), g = await guest('Ben', 'http', h, { ...devices['iPhone 13'], viewport: { width: 375, height: 667 } });
    await club(h, 20); await club(g, 0);
    await until(h, () => __fm.net.canStart);
    await go(h, 'mpstart');
    await until(g, () => __fm.G?.me === 0);
    await h.evaluate(() => { const C = __fm.G.cup, out = (c) => { const f = C.cur.find((q) => q[0] === c || q[1] === c); if (f) { const k = C.bye.findIndex((x) => x !== 20 && x !== 0); [f[f.indexOf(c)], C.bye[k]] = [C.bye[k], c]; } }; out(0); if (!C.cur.some((q) => q[0] === 20 || q[1] === 20)) { C.cur[0][0] = [20, C.bye.splice(C.bye.indexOf(20), 1, C.cur[0][0])][0]; } C.days = [0, 8, 13, 19, 25, 31]; __fm.net.session.sync(); });
    check(await until(g, () => /Dein Team hat frei/.test(document.body.textContent)), 'Ben sieht, dass er frei hat');
    await shot(g, 'frei');
    await h.evaluate(() => { __fm.G.press.q = { k: 'serie', a: { n: 3 } }; __fm.A.go('home'); });
    await go(h, 'press:2');
    check(await until(h, () => __fm.G.press.res && !__fm.G.press.q), 'Presse im Mehrspieler');
    await ready(h); await g.locator('header [data-do="ready"]').tap();
    check(await live(g) && await g.evaluate(() => __fm.live.watch && !document.querySelector('[data-do="lt:taktik"]')), 'Ben schaut zu, ohne Taktik und Wechsel');
    await fast(h);
    // Szene beim Gastgeber
    await h.evaluate(() => { const l = __fm.net.session.live[0], s = l.side(20); s.ask = { n: ++l.m.askN, k: 'front', mn: l.m.minute(), t: 'Die Zeit läuft euch davon', x: 'Probe', p: 0, o: [['Alles nach vorn', 'x'], ['Lange Bälle', 'y'], ['Geduldig bleiben', 'z']] }; });
    await go(h, 'ans:0');
    check(await until(h, () => { const s = __fm.net.session.live[0].side(20); return !s.ask && s.tac.ment === 95; }), 'Szene beantwortet');
    // Gleichstand erzwingen bis zum Elfmeterschießen
    await h.evaluate(() => { const m = __fm.net.session.live[0].m; window.gleich = setInterval(() => { if (m.half < 5) m.s[0].g = m.s[1].g = Math.max(m.s[0].g, m.s[1].g); }, 5); });
    for (const k of ['ht', 'et', 'so']) {
      check(await until(g, (x) => __fm.live.msg === x, k, 40000), { ht: 'Halbzeit', et: 'Verlängerung', so: 'Elfmeterschießen' }[k]);
      await until(h, (x) => __fm.live.msg === x, k);
      if (k === 'ht') { await go(h, 'speech:ruhig'); check(await until(h, () => __fm.net.session.live[0].side(20).talked === 'ruhig'), 'Ansprache'); }
      if (k === 'so') await h.locator('#spd').fill('3');
      await go(h, 'mgo');
    }
    check(await until(g, () => __fm.live.pens?.flat().length > 3), 'Ben sieht die Elfmeter');
    await shot(g, 'elfer');
    await fast(h);
    check(await until(g, () => __fm.live.ended && __fm.live.feed.result, null, 40000), 'Abpfiff bei Ben');
    await until(h, () => __fm.live.ended && __fm.live.feed.result);
    const [a, b] = await Promise.all([h, g].map((p) => p.evaluate(() => __fm.live.pens.map((l) => l.filter(Boolean).length).join(':'))));
    check(a === b && await h.evaluate((x) => __fm.G.cup.old[0].some((f) => f[4] === x), a), `Elfmeterschießen überall ${a}`);
    await go(g, 'done');
    await go(h, 'done');
    await go(h, 'close');
    await same([h, g], 'Gleiche Welt nach dem Pokal');
    check(await g.evaluate(() => Object.keys(localStorage).every((k) => !/slot|meta|profil/.test(k))), 'Nichts gespeichert');
  }
  check(!errors.length, `Keine Skriptfehler ${errors.slice(0, 4).join(' | ')}`);
} catch (e) {
  check(false, `Abbruch: ${e.message.slice(0, 400)}`);
  for (const p of pages) await p.screenshot({ path: `${shots || '.'}/abbruch-${part}-${p.label}.png` }).catch(() => {});
  if (errors.length) console.log(errors.slice(0, 5).join('\n'));
}
console.log(`[${part}] ${bad ? `${bad} Fehler` : 'bestanden'}`);
await browser.close();
