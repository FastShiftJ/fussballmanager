// Gastgeber in diesem Prozess, Mitspieler in Threads, dazwischen eine Leitung mit schwankender Laufzeit.
import { Worker } from 'node:worker_threads';
import { HostSession } from '../js/net/hostSession.js';
import { check, pitch } from './load.mjs';

export async function table(players, options, { lag = 20 } = {}) {
  const peers = new Map(), stats = { bytes: 0, sent: 0, big: 0 }, host = { events: [], view: null, day: 0 };
  let serial = 0;
  const box = { host, stats, peers, session: null };
  const later = (peer, dir, fn) => { peer[dir] = Math.max(Date.now() + lag * (0.4 + Math.random()), peer[dir] || 0); setTimeout(fn, peer[dir] - Date.now()); };

  box.connect = async (id) => {
    const w = new Worker(new URL('./client.mjs', import.meta.url), { workerData: { id } });
    const peer = { w, id, wait: new Map() };
    await new Promise((r) => { w.once('message', r); });
    w.on('error', (e) => check(false, `Mitspieler ${id}: ${e.stack}`));
    w.on('message', ({ net, n, r, e }) => {
      if (net) later(peer, 'up', () => {
        const m = JSON.parse(net);
        if (peers.get(id) !== peer) return;
        const res = box.session.request(id, m[2], m[3]);
        if (m[1]) box.send(id, ['a', m[1], res]);
      });
      else if (n) { const q = peer.wait.get(n); peer.wait.delete(n); if (e) { check(false, `Auftrag bei ${id}: ${e}`); q(undefined); } else q(r); }
    });
    peer.run = (run) => new Promise((r) => { peer.wait.set(++serial, r); w.postMessage({ run, n: serial }); });
    peers.set(id, peer);
    return peer;
  };
  box.send = (id, msg) => {
    const net = JSON.stringify(msg), peer = peers.get(id);
    if (!peer) return;
    stats.bytes += net.length;
    stats.sent++;
    stats.big = Math.max(stats.big, net.length);
    later(peer, 'down', () => peer.w.postMessage({ net }));
  };
  for (const p of players.slice(1)) await box.connect(p.id);
  box.session = new HostSession(players, options, box.send, (k, d) => {
    if (k === 'live') host.view = d;
    if (k === 'day') host.day++;
    if (k === 'admit') { const p = players.find((q) => q.id === d.id); setTimeout(() => box.session.join(d.id, p.name, d.club)); }
  });
  const pt = pitch();
  let last = performance.now();
  const t = setInterval(() => {
    const now = performance.now(), dt = Math.min(1.5, (now - last) / 1000);
    last = now;
    box.session.advance(dt);
    host.view?.advance(dt, pt, (k, d) => { if (k === 'events') host.events.push(...d); });
  }, 50);
  box.wait = async (fn, ms = 20000) => { for (const s = Date.now(); Date.now() - s < ms;) { if (fn()) return true; await new Promise((r) => { setTimeout(r, 10); }); } return false; };
  box.settle = () => new Promise((r) => { setTimeout(r, lag * 6 + 120); });
  box.drop = async (id) => { const p = peers.get(id); peers.delete(id); box.session.leave(id); await p.w.terminate(); };
  box.close = async () => { clearInterval(t); for (const p of peers.values()) await p.w.terminate(); };
  return box;
}

/** Kurzfassung der gemeinsamen Welt; muss bei allen gleich sein. */
export const DIGEST = `(() => { const r = (v) => Math.round(v * 10) / 10, P = Object.values(G.pl).map((p) => [p.id, p.fn, p.ln, p.age, p.pos, p.cl, p.a.map(r), r(p.pot), r(p.fit), r(p.mor), p.inj && [p.inj.n, p.inj.w], p.sus, p.yc, p.ct, p.wage, p.no, p.tl, p.ex, p.s.m, p.s.g, p.s.a, p.c.g]);
  return JSON.stringify([G.season, G.md, G.lg, !!G.phaseEnd, G.humans, G.fx, G.clubs.map((c) => [c.id, c.n, c.lg, c.fans, c.stands, c.fac, c.build, c.form]), P]); })()`;
