// Laufendes Spiel auf dem Bildschirm eines Teilnehmers. Züge kommen vom Gastgeber mit Zeitangabe und werden mit einem
// kleinen, sich anpassenden Rückstand abgespielt. Auch der Gastgeber selbst sieht sein Spiel auf diesem Weg.
/* global G, L, W, FORMATIONS, FORM_KEYS, Match, clamp */
import { unpackEvent, unpackMove, unpackStats } from './codec.js';

/**
 * Schätzt die Zeit des Gastgebers und läuft ihr hinterher, damit immer der nächste Zug schon da ist.
 * Unregelmäßige Leitungen (HTTP) vergrößern den Rückstand von selbst.
 */
export class NetClock {
  constructor() {
    this.t = null;
    this.latest = 0;
    this.since = 0;
    this.gap = 0.1;
    this.delay = 0.2;
    this.last = false;           // nach dem Abpfiff kommt nichts mehr: Die Uhr läuft dann ohne neue Meldungen weiter
  }

  receive(t) {
    if (this.t === null) this.t = t - this.delay;
    else if (this.since > 0) this.gap = Math.max(Math.min(this.since, 1.2), this.gap * 0.985);
    this.latest = Math.max(this.latest, t);
    this.since = 0;
  }

  advance(dt) {
    if (this.t === null) return 0;
    this.since += dt;
    const want = clamp(this.gap * 1.2 + 0.04, 0.14, 0.9);
    this.delay += (want - this.delay) * (1 - Math.exp(-1.5 * dt));
    const err = this.latest + (this.last ? this.since : Math.min(this.since, this.gap)) - this.delay - this.t;
    this.t = Math.abs(err) > 1.5 ? this.t + err : this.t + dt * (1 + clamp(err * 2, -0.7, 0.7));
    return this.t;
  }
}

/** Abbild eines Spiels mit denselben lesbaren Feldern wie Match; gerechnet wird hier nichts. */
class RemoteMatch {
  constructor(start) {
    this.men = new Map();
    this.goals = [];
    this.half = start.half;
    this.clock = start.clock;
    this.over = false;
    this.h = null;
    this.s = start.sides.map((side, i) => {
      const s = { i, id: start.f[i], g: start.score[i], tac: null, auto: false, on: [], bench: [], off: [], st: unpackStats(start.stats[i]) };
      this.setSide(s, side);
      return s;
    });
    this.setFit(start.fit);
  }

  minute() { return Match.prototype.minute.call(this); }
  minuteText() { return Match.prototype.minuteText.call(this); }

  man(id) {
    if (!id) return null;
    let q = this.men.get(id);
    if (!q) {
      const p = G.pl[id];
      if (!p) return null;
      q = { p, id, k: -1, pos: p.pos, sx: 0, sy: 0, fit: p.fit, x: L / 2, y: W / 2, px: L / 2, py: W / 2, yel: 0, inj: null };
      this.men.set(id, q);
    }
    return q;
  }

  setSide(s, [form, subs, on, bench, off]) {
    const before = new Set(s.on);
    s.form = FORM_KEYS[form];
    s.subs = subs;
    s.on = on.map(([id, k, yel, inj, x, y]) => {
      const q = this.man(id);
      [q.pos, q.sx, q.sy] = FORMATIONS[s.form][k];
      Object.assign(q, { k, yel, inj: inj || null });
      if (!before.has(q)) { q.x = q.px = x / 10; q.y = q.py = y / 10; }
      return q;
    });
    s.bench = bench.map((id) => this.man(id));
    s.off = off.map((id) => this.man(id));
  }

  /** Seitenwechsel wie in Match.flip() */
  turn(half) {
    if (half % 2 !== this.half % 2) for (const s of this.s) for (const q of s.on) { q.x = L - q.x; q.y = W - q.y; }
    this.half = half;
  }

  setFit(fit) {
    this.s.forEach((s, i) => [...s.on, ...s.bench].forEach((q, j) => { q.fit = fit[i][j] ?? q.fit; }));
  }

  events(list) {
    return list.map((v) => {
      const e = unpackEvent(v, (id) => this.man(id));
      [this.s[0].g, this.s[1].g] = e.sc;
      return e;
    });
  }

  /** Beginnt einen Zug und liefert ihn in der Form von Match.step(). */
  take(raw) {
    const g = unpackMove(raw);
    this.turn(g.half);
    let i = 0;
    for (const s of this.s) {
      for (const q of s.on) {
        q.px = q.x;
        q.py = q.y;
        q.x = g.pos[i++] / 10;
        q.y = g.pos[i++] / 10;
      }
    }
    this.half = g.half;
    this.clock = g.clock;
    this.h = this.man(g.h);
    g.ev = this.events(g.ev);
    g.h = this.h;
    return g;
  }
}

export class LiveView {
  /** start: vom Gastgeber gepackter Zustand, siehe LiveMatch.start(). */
  constructor(start) {
    this.f = start.f;
    this.me = start.me;
    this.match = new RemoteMatch(start);
    Object.assign(this.match.s[start.me], { tac: start.tac, auto: start.auto });
    this.log = this.match.events(start.log);
    [this.match.s[0].g, this.match.s[1].g] = start.score;
    Object.assign(this, { watch: start.watch, cup: start.cup, kind: start.pk, ask: start.ask, asked: null });
    this.match.s[start.me].talked = start.talked;
    this.others = start.others.map(([lg, f]) => ({ lg, f, m: null }));
    this.started = start.t > start.kick;
    this.pause = start.pause;
    this.clock = new NetClock();
    this.clock.receive(start.t);
    this.queue = [];
    this.cur = null;
    this.grades = null;
    this.result = null;
  }

  receive([type, t, items, others]) {
    if (type === 'q') { this.ask = t; return; }
    this.clock.receive(t);
    this.queue.push(...items);
    if (items.some((i) => i[0] === 'o')) this.clock.last = true;
    for (const [i, goals] of others || []) {
      const list = [];
      for (let k = 0; k < goals.length; k += 2) list.push({ m: goals[k], s: goals[k + 1] });
      if (this.others[i]) this.others[i].m = { goals: list };
    }
  }

  /**
   * Schreibt die Anzeige um dt Sekunden fort. pitch ist die Spielfeldansicht.
   * emit(kind, data): 'events' Liste · 'ask' Szene oder null · 'pause' Sekunden (0: weiter) · 'side' · 'over'
   */
  advance(dt, pitch, emit) {
    const t = this.clock.advance(dt);
    if (this.ask !== this.asked) { this.asked = this.ask; emit('ask', this.ask); }
    for (let guard = 0; guard < 400; guard++) {
      const next = this.queue[0], due = next && next[1] <= t, c = this.cur;
      if (due && next[0] !== 'm') { this._info(this.queue.shift(), emit); continue; }
      if (c) {
        const k = c.len > 0 ? (t - c.at) / c.len : 1;
        pitch.t = c.dur * Math.min(1, Math.max(0, k));
        if (k < 1) break;
        this.cur = null;
        if (c.ev.length) emit('events', c.ev);
        continue;
      }
      if (!due) break;
      this.cur = this.match.take(this.queue.shift());
      pitch.play(this.cur);
      if (!this.started) { this.started = true; emit('pause', 0); }
    }
  }

  _info([kind, , ...v], emit) {
    const m = this.match;
    if (kind === 'r') { m.setSide(m.s[v[0]], v[1]); emit('side'); }
    else if (kind === 'f') m.setFit(v[0]);
    else if (kind === 's') m.s.forEach((s, i) => { s.st = unpackStats(v[0][i]); });
    else if (kind === 'e') { if (this.cur?.ev.length) emit('events', this.cur.ev); this.cur = null; emit('events', m.events(v[0])); }
    else if (kind === 'h') { this.pause = v[0]; if (v[1]) this.kind = v[1]; emit('pause', v[0]); }
    else if (kind === 'o') { if (this.cur?.ev.length) emit('events', this.cur.ev); this.cur = null; m.over = true; if (m.half < 2) m.turn(2); emit('over'); }
  }
}
