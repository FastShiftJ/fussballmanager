// Ein Mitspieler in einem eigenen Thread mit eigener Welt. Bekommt Nachrichten des Gastgebers und führt Aufträge des Tests aus.
import { parentPort, workerData } from 'node:worker_threads';
import { ev, pitch } from './load.mjs';
import { RemoteSession } from '../js/net/remoteSession.js';

let s = null, view = null, stand = null;
const p = pitch(), seen = { events: 0, goals: 0, over: 0, live: 0, day: 0 };
const G = () => ev('G');
const send = (m) => parentPort.postMessage({ net: JSON.stringify(m) });
const wait = async (fn, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (fn()) return true; await new Promise((r) => { setTimeout(r, 10); }); } return false; };
const cmd = (name, ...args) => new Promise((r) => { s.cmd(name, args, r); });
setInterval(() => view?.advance(0.05, p, (k, d) => {
  if (k === 'events') { seen.events += d.length; seen.goals += d.filter((e) => e.t === 'goal').length; }
  if (k === 'over') seen.over++;
}), 50);

parentPort.on('message', async ({ net, run, n }) => {
  if (net) {
    const m = JSON.parse(net);
    if (m[0] === 'start') {
      s = new RemoteSession(workerData.id, m[1], send, (k, d) => {
        if (k === 'live') { view = d; seen.live++; }
        if (k === 'state') stand = d;
        if (k === 'day') seen.day++;
      });
      stand = m[1].state;
    } else s?.receive(m);
  } else if (run) {
    try {
      const f = new Function('G', 'ev', 's', 'cmd', 'wait', 'seen', 'getView', 'getStand', `return (async () => { ${run} })()`);
      parentPort.postMessage({ n, r: await f(G(), ev, s, cmd, wait, seen, () => view, () => stand) });
    } catch (err) { parentPort.postMessage({ n, e: String(err.stack || err) }); }
  }
});
parentPort.postMessage({ up: 1 });
