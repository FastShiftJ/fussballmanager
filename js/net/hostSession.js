// Sitzung des Gastgebers: führt die maßgebliche Welt, prüft Anfragen aller Trainer, rechnet die Spiele und verteilt
// Änderungen. Mitspieler sehen nur, was hier entschieden wurde. Mit Anzeige und Netz spricht die Klasse nur über send().
/* global G, CUR, as, each, human, mgrOf, newWorld, newManager, startJob, takeJob, jobOffers, newSeason, playDay, dayFixtures, matchFor, refill,
   autoLineup, cleanLineup, runCmd, cleanTac, halftimeTalk, decide, NEGS, FORM_KEYS, PRESETS, SPEEDS, CLUBS, clamp */
import { LiveView } from './liveView.js';
import { packEvent, packFit, packManager, packMove, packSide, packStats, PLAN_KEYS, sideMark, WorldSync } from './codec.js';

const SEND = 0.1;                // Sekunden zwischen zwei Lagemeldungen eines Spiels
const URGENT = 0.045;            // schneller, wenn etwas passiert ist
const KICKOFF = 3;               // Vorlauf bis zum Anpfiff
const GOAL = 2.3;                // Jubel nach einem Tor
const ASK = 14;                  // so lange wartet eine Szene am Spielfeldrand auf Antwort
const PENALTY = 6;               // so lange darf die Wahl des Elfmeterschützen das Spiel aufhalten
const BACK_STEPS = 140;          // Schritte der übrigen Partien je Takt
const LATE = ['neg', 'bid', 'negend', 'job'];                       // zwischen zwei Saisons noch möglich
const GONE = { err: 'Das ist gerade nicht möglich.' };

/** Ein Spiel mit mindestens einem Menschen: rechnet Zug für Zug im gemeinsamen Tempo und sammelt, was zu melden ist. */
class LiveMatch {
  constructor({ f, lg, cup }) {
    Object.assign(this, { f, lg, cup });
    this.m = matchFor(f, cup);
    this.kind = '';              // welche Pause gerade läuft: ht, et oder so
    this.asked = [null, null];   // zuletzt gemeldete Szene je Seite
    this.askT = [0, 0];
    this.t = 0;                  // Sekunden seit Beginn der Übertragung
    this.end = KICKOFF;          // Ende des laufenden Zugs
    this.items = [];
    this.pause = 0;
    this.done = false;
    this.marks = this.m.s.map(sideMark);
    this.statT = this.fitT = 0;
    this.stat = '';
  }

  side(club) { return this.m.s.find((s) => s.id === club); }

  _info(kind, at, ...v) {
    this.items.push([kind, Math.round(at * 1000) / 1000, ...v]);
    this.urgent = true;
  }

  /** Meldet Aufstellungen, wenn sich dort etwas geändert hat. */
  sides(at = this.t) {
    this.m.s.forEach((s, i) => {
      const mark = sideMark(s);
      if (mark === this.marks[i]) return;
      this.marks[i] = mark;
      this._info('r', at, i, packSide(s));
    });
  }

  advance(dt, speed, go) {
    const { m } = this;
    if (this.done) return;
    this.t += dt;
    if (this.pause) {
      if (go) this.pauseEnd = Math.min(this.pauseEnd, this.t);
      if (this.t < this.pauseEnd) return;
      this.pause = 0;
      this.end = this.t;
      this._info('h', this.t, 0);
    }
    for (let n = 0; !m.over && this.end <= this.t && n < 60; n++) {
      this.hold = 0;
      const at = this.end, g = m.step(), len = g.dur / speed;
      this.sides(at);
      this.items.push(packMove(m, g, at, len));
      this.end = at + len;
      if (g.goal !== undefined) { this.end += GOAL / Math.max(1, speed / 3); this.urgent = true; }
      const rest = g.ev.find((e) => e.t === 'ht' || e.t === 'et' || e.t === 'so');
      if (rest) {
        this.kind = rest.t;
        this.pause = rest.t === 'ht' ? Math.round(Math.min(20, 6 + 40 / speed)) : 6;
        this.pauseEnd = this.end + this.pause;
        this._info('h', this.end, this.pause, this.kind);
        this.onRest?.();
        break;
      }
      if (m.s.some((s) => s.ask?.k === 'elfer')) { this.hold = this.end; this.end += PENALTY; break; }
    }
    for (const s of m.s) {
      if (s.ask !== this.asked[s.i]) { this.asked[s.i] = s.ask; this.askT[s.i] = this.t; this.onAsk?.(s); }
      // Im Mehrspieler läuft die Partie weiter; wer nicht antwortet, überlässt es dem Co-Trainer
      if (s.ask && this.t - this.askT[s.i] > ASK) { s.ask = this.asked[s.i] = null; this.onAsk?.(s); }
    }
    if (this.t >= this.statT) {
      this.statT = this.t + 0.7;
      const s = JSON.stringify(packStats(m));
      if (s !== this.stat) { this.stat = s; this.items.push(['s', this.t, JSON.parse(s)]); }
    }
    if (this.t >= this.fitT) { this.fitT = this.t + 2; this.items.push(['f', this.t, packFit(m)]); }
    if (m.over && this.end <= this.t) this._finish();
  }

  /** Rechnet den Rest ohne Bilder zu Ende. */
  skip() {
    const { m } = this, list = [];
    if (this.done) return;
    for (const s of m.s) { s.mom = false; s.ask = null; }
    while (!m.over) list.push(...m.step().ev);
    this.end = this.t;
    if (list.length) this._info('e', this.end, list.map(packEvent));
    this.sides(this.end);
    this._finish();
  }

  _finish() {
    this.done = true;
    this._info('s', this.end, packStats(this.m));
    this._info('o', this.end);
  }

  /** Ausgangszustand für einen Teilnehmer, zum Anpfiff oder beim Wiedereinstieg. */
  start(club, others) {
    const { m } = this, me = Math.max(0, m.s.findIndex((s) => s.id === club)), watch = !this.f.slice(0, 2).includes(club);
    return {
      watch, cup: this.cup, so: m.so, pk: this.kind,
      f: this.f.slice(0, 2), me, t: this.t, kick: KICKOFF, half: m.half, clock: Math.round(m.clock), score: m.s.map((s) => s.g), sides: m.s.map(packSide),
      stats: packStats(m), fit: packFit(m), tac: watch ? {} : m.s[me].tac, auto: watch || m.s[me].auto, talked: watch ? '' : m.s[me].talked, log: m.log.map(packEvent), pause: this.pause, ask: watch ? null : m.s[me].ask, others: others.map((o) => [o.lg, o.f.slice(0, 2)]),
    };
  }

  /** Noten der eigenen Mannschaft: [Spieler, Note, Tore, Vorlagen] */
  grades(club) {
    const s = this.side(club);
    if (!s) return [];
    return [...s.on, ...s.off].map((q) => [q.id, this.m.grade(q), q.g, q.a]).sort((a, b) => a[1] - b[1]);
  }
}

export class HostSession {
  /**
   * players: [{ id, name, club }], Gastgeber (id 0) zuerst. options: { sp, limit }.
   * send(id, Nachricht) verschickt an Mitspieler, emit(kind, data) meldet an die eigene Oberfläche.
   */
  constructor(players, options, send, emit) {
    this.id = 0;
    this.send = send;
    this.emit = emit;
    this.options = options;
    this.phase = 'plan';                    // plan · live · end
    this.ready = new Set();
    this.skips = new Set();
    this.goes = new Set();
    this.waiting = new Map();               // wer erst nach dem Spieltag einsteigen kann: id → Verein
    this.peers = new Map();                 // Mitspieler mit Zugang: id → zuletzt verschickter eigener Bereich
    this.live = [];
    this.back = [];
    this.view = null;
    this.world = new WorldSync();
    const [host, ...rest] = players;
    newWorld(host.name, host.club);
    G.men = [{ ...newManager(host.name, host.club), pid: 0, bot: false }];
    G.deals = [];
    for (const p of rest) this._hire(p.id, p.name, p.club);
    this._humans();
    this.world.diff();
    for (const p of rest) this._admit(p.id);
    this._limit();
  }

  // ---------------------------------------------------------------- Trainer

  index(id) { return G.men.findIndex((m) => m.pid === id && !m.bot); }
  manager(i) { return i === CUR ? G : G.men[i]; }
  get active() { return G.men.filter((m) => !m.bot).map((m) => m.pid); }

  _hire(id, name, club) {
    G.men.push({ ...newManager(name, club), pid: id, bot: false });
    as(G.men.length - 1, () => startJob(club, true));
  }

  _humans() {
    G.humans = G.men.flatMap((m, i) => (m.bot ? [] : [{ id: m.pid, n: this.manager(i).mgr, c: this.manager(i).me }]));
  }

  /** Zugang zur laufenden Liga. Liefert '' oder den Grund, warum es noch nicht geht. */
  join(id, name, club) {
    if (this.index(id) >= 0) return '';
    const old = G.men.findIndex((m) => m.bot && m.mgr === name && !m.sacked), back = old >= 0 && !human(G.men[old].me);
    const mine = back && this.phase === 'live' && this.live.find((l) => !l.done && l.f.includes(G.men[old].me));
    if (this.phase !== 'plan' && !mine) {
      if (!back && !this.free(club)) return 'Wähle zuerst einen freien Verein.';
      this.waiting.set(id, club);
      this.state();
      return '';
    }
    if (back) {
      const m = G.men[old];
      Object.assign(m, { bot: false, pid: id });
      as(old, () => {
        if (m.since !== G.season) startJob(G.me);                    // inzwischen läuft eine neue Saison mit neuen Zielen
        else { G.offers = []; cleanLineup(true); }
      });
      if (mine) Object.assign(mine.side(m.me), { human: true, auto: m.auto, mom: true });
    } else {
      if (!this.free(club)) return 'Wähle zuerst einen freien Verein.';
      this._hire(id, name, club);
    }
    this.waiting.delete(id);
    this._humans();
    this.sync();
    this._admit(id);
    if (mine) this._sendLive(id);
    this.state();
    return '';
  }

  free(club) { return Number.isInteger(club) && club >= 0 && club < CLUBS.length && !human(club); }

  /** Vollständiger Zustand für jemanden, der gerade einsteigt. */
  _admit(id) {
    const own = packManager(this.manager(this.index(id)));
    this.peers.set(id, own);
    this.send(id, ['start', { world: this.world.full(), own: unjson(own), state: this._state() }]);
  }

  /** Jemand ist gegangen: Sein Verein wird ab sofort wie die übrigen vom Computer geführt. */
  leave(id) {
    this.waiting.delete(id);
    this.peers.delete(id);
    for (const s of [this.ready, this.skips, this.goes]) s.delete(id);
    const i = this.index(id);
    if (i < 1) { this.state(); return; }
    const m = G.men[i], c = G.clubs[m.me];
    NEGS.delete(m.me);
    Object.assign(m, { bot: true, pid: -1, since: G.season });
    Object.assign(c, { form: m.form, tac: { ...m.tac } });
    G.deals = G.deals.filter((d) => d.from !== m.me && d.to !== m.me);
    for (const l of this.live) { const s = l.side(m.me); if (s) Object.assign(s, { human: false, auto: true, mom: false, ask: null }); }
    if (this.phase !== 'live') refill(m.me);
    this._humans();
    this.sync();
    this._check();
    this.state();
  }

  // ---------------------------------------------------------------- Abgleich

  /** Schickt allen, was sich an der Welt und an ihrem eigenen Bereich geändert hat. */
  sync(echo = true) {
    const shared = this.world.diff();
    for (const [id, was] of this.peers) {
      const now = packManager(this.manager(this.index(id))), own = {};
      let any = false;
      for (const k in now) if (now[k] !== was[k]) { own[k] = JSON.parse(now[k]); any = true; }
      this.peers.set(id, now);
      if (shared || any) this.send(id, ['w', shared || 0, any ? own : 0]);
    }
    if (echo) this.emit('sync');
  }

  _state() {
    const { phase, options, ready, skips, goes, waiting } = this;
    return { phase, sp: options.sp, limit: options.limit, ready: [...ready], skips: [...skips], goes: [...goes], wait: [...waiting.keys()], left: this.deadline ? Math.max(0, Math.round((this.deadline - performance.now()) / 1000)) : 0 };
  }

  /** Verteilt, wer bereit ist, Tempo und Bedenkzeit. */
  state() {
    const s = this._state();
    for (const id of this.peers.keys()) this.send(id, ['s', s]);
    for (const id of this.waiting.keys()) this.send(id, ['wait']);
    this.emit('state', s);
  }

  _limit() { this.deadline = this.options.limit ? performance.now() + this.options.limit * 60000 : 0; }

  setOption(k, v) {
    this.options[k] = v;
    if (k === 'limit' && this.phase !== 'live') this._limit();
    this.state();
  }

  // ---------------------------------------------------------------- Anfragen

  /** Oberfläche des Gastgebers: derselbe Weg wie für Mitspieler, nur ohne Leitung. */
  cmd(name, args, done) { done(this.request(0, name, args)); }
  act(name, ...args) { this.request(0, name, args); }
  touched() {}

  /** Prüft und erledigt eine Anfrage; liefert das Ergebnis für den, der gefragt hat. */
  request(id, name, args) {
    const i = this.index(id);
    if (i < 0 || !Array.isArray(args)) return GONE;
    const own = this.manager(i);
    if (name === 'ready') {
      if (this.phase === 'live' || own.sacked) return GONE;
      if (args[0]) this.ready.add(id); else this.ready.delete(id);
      this.state();
      this._check();
      return {};
    }
    if (this.phase === 'live') return this._inMatch(id, own, name, args);
    if (this.phase === 'end' && !LATE.includes(name)) return GONE;
    let res;
    try {
      res = as(i, () => runCmd(name, args)) || {};
    } catch (err) {
      console.error(err);
      return GONE;
    }
    // Der Absender kennt seine gemeldete Aufstellung schon; zurück geht nur, was hier korrigiert wurde
    const was = this.peers.get(id);
    if (name === 'plan' && was && args[0]) for (const k of PLAN_KEYS) if (args[0][k] !== undefined) was[k] = JSON.stringify(args[0][k]);
    if (name === 'job') this._humans();
    this.sync(id !== 0);
    return res;
  }

  _inMatch(id, own, name, args) {
    const l = this.live.find((q) => q.f.includes(own.me) && q.side(own.me).human);
    if (name === 'mskip') {
      if (args[0]) this.skips.add(id); else this.skips.delete(id);
      this.state();
      this._check();
      return {};
    }
    if (!l || l.done) return GONE;
    const { m } = l, s = l.side(own.me), on = (q) => s.on.find((p) => p.id === q);
    if (name === 'mtalk') { const t = halftimeTalk(m, s, args[0]); return t ? { msg: t } : GONE; }
    if (name === 'mans') {
      m.ev = [];
      const t = decide(m, s, args[0], args[1]), ev = m.ev.splice(0);
      l.asked[s.i] = s.ask;
      if (l.hold) { l.end = Math.max(l.hold, l.t); l.hold = 0; }
      if (ev.length) l._info('e', l.t, ev.map(packEvent));
      l.sides();
      return t ? { msg: t, tac: s.tac } : GONE;
    }
    if (name === 'mgo') { this.goes.add(id); this.state(); return {}; }
    if (name === 'mtac') { s.tac = cleanTac(args[0], s.tac); return {}; }
    if (name === 'mauto') { s.auto = !!args[0]; return {}; }
    if (name === 'mform') {
      if (!FORM_KEYS.includes(args[0])) return GONE;
      m.setForm(s, args[0]);
    } else if (name === 'mswap') {
      const a = on(args[0]), b = on(args[1]);
      if (!a || !b || a === b) return GONE;
      m.swap(a, b);
    } else if (name === 'msub') {
      const out = on(args[0]), inn = s.bench.find((p) => p.id === args[1]);
      m.ev = [];
      if (!out || !inn || inn.inj || !m.sub(s, out, inn)) return GONE;
      l._info('e', l.t, m.ev.splice(0).map(packEvent));
    } else return GONE;
    l.sides();
    return {};
  }

  // ---------------------------------------------------------------- Ablauf

  /** Geht es weiter? Sobald alle bereit sind oder alle das Ergebnis sofort wollen. */
  _check() {
    const all = this.active;
    if (this.phase === 'live') {
      if (this.live.length && this.active.every((id) => this.skips.has(id) || this._doneFor(id))) for (const l of this.live) l.skip();
    } else if (all.every((id) => this.ready.has(id))) this.proceed();
  }

  _doneFor(id) {
    const { me } = this.manager(this.index(id)), l = this.live.find((q) => q.f.includes(me));
    return !l || l.done;
  }

  /** Nächster Spieltag oder nächste Saison, auch wenn noch jemand überlegt. */
  proceed() {
    if (this.phase === 'live') return;
    NEGS.clear();
    this.ready.clear();
    each(() => {                              // wer noch keinen neuen Verein gewählt hat, bekommt das erste Angebot
      if (G.sacked) takeJob(G.jobs.find((c) => !human(c)) ?? jobOffers()[0]);
    });
    this._humans();
    if (this.phase === 'end') {
      newSeason();
      this.phase = 'plan';
      this._limit();
      this.sync();
      this.state();
      this._letIn();
      return;
    }
    this.phase = 'live';
    this.deadline = 0;
    this.skips.clear();
    this.goes.clear();
    this.live = dayFixtures(true).map((o) => new LiveMatch(o));
    // „Gleich weiter“ gilt nur für die laufende Pause, nicht auch für die Verlängerung
    for (const l of this.live) l.onRest = () => { for (const id of this._players(l)) this.goes.delete(id); this.state(); };
    for (const l of this.live) l.onAsk = (s) => { for (const id of this._players(l)) if (this.manager(this.index(id)).me === s.id) this._post(id, ['q', s.ask]); };
    this.back = dayFixtures(false);
    this.backAt = 0;
    this.goals = new Map();
    this.sinceSend = 0;
    this.sync();                              // Nachrücker in den Aufstellungen
    this.state();
    for (const id of this.active) this._sendLive(id);
  }

  _others(l) { return [...this.live.filter((q) => q !== l), ...this.back].filter((o) => o.lg === l.lg); }

  _sendLive(id) {
    const { me } = this.manager(this.index(id)), l = this.live.find((q) => q.f.includes(me)) || this.live[0];   // ohne eigenes Pokalspiel: zuschauen
    const start = l.start(me, this._others(l));
    // Was schon gesammelt, aber noch nicht verschickt ist, steckt bereits im Ausgangszustand
    this._flush(l);
    if (id) this.send(id, ['k', start]);
    else { this.view = new LiveView(JSON.parse(JSON.stringify(start))); this.emit('live', this.view); }
    const goals = this._goals(l, true);
    if (goals.length) this._post(id, ['l', l.t, [], goals]);
  }

  _post(id, msg) {
    if (id) this.send(id, msg);
    else this.view?.receive(JSON.parse(JSON.stringify(msg)));
  }

  _players(l) { return this.active.filter((id) => l.f.includes(this.manager(this.index(id)).me)); }

  /** Spieler und, an Pokaltagen, alle ohne eigenes Spiel. */
  _watchers(l) {
    const own = this._players(l);
    return l === this.live[0] ? [...own, ...this.active.filter((id) => !this.live.some((q) => q.f.includes(this.manager(this.index(id)).me)))] : own;
  }

  /** Tore der übrigen Partien dieser Liga; ohne all nur, was sich geändert hat. */
  _goals(l, all = false) {
    const out = [];
    this._others(l).forEach((o, i) => {
      if (!o.m || (this.back.includes(o) && !o.m.over)) return;
      const list = o.m.goals.flatMap((g) => [g.m, g.s]), key = `${l.f[0]}.${i}`, mark = String(list) || '-';
      if (!all && this.goals.get(key) === mark) return;
      if (!all) this.goals.set(key, mark);
      out.push([i, list]);
    });
    return out;
  }

  _flush(l) {
    const items = l.items, goals = this._goals(l), text = ['l', Math.round(l.t * 1000) / 1000, items, goals.length ? goals : 0];
    l.items = [];
    l.urgent = false;
    for (const id of this._watchers(l)) if (id ? this.peers.has(id) : this.view) this._post(id, text);
  }

  _background(steps) {
    while (steps > 0 && this.backAt < this.back.length) {
      const o = this.back[this.backAt];
      o.m ||= matchFor(o.f, o.cup);
      if (o.m.over) { this.backAt++; continue; }
      o.m.step();
      steps--;
    }
  }

  /** Takt des Gastgebers, unabhängig von der Anzeige. dt in echten Sekunden. */
  advance(dt) {
    if (this.phase !== 'live') {
      // Nicht ohne den Gastgeber beginnen, wenn er gerade in einem anderen Tab ist
      if (this.deadline && performance.now() >= this.deadline && !globalThis.document?.hidden) this.proceed();
      return;
    }
    const speed = SPEEDS[this.options.sp];
    for (const l of this.live) l.advance(dt, speed, l.pause && this._players(l).every((id) => this.goes.has(id)));
    this._background(BACK_STEPS * Math.max(1, dt / 0.05));
    this.sinceSend += dt;
    const over = this.live.every((l) => l.done);
    if (this.sinceSend >= SEND || over || (this.sinceSend >= URGENT && this.live.some((l) => l.urgent))) {
      this.sinceSend = 0;
      for (const l of this.live) this._flush(l);
    }
    if (over) this._endDay();
  }

  _endDay() {
    this._background(Infinity);
    const { live } = this, grades = new Map(this.active.map((id) => { const { me } = this.manager(this.index(id)); return [id, live.find((l) => l.f.includes(me))?.grades(me) || []]; }));
    const res = playDay([...live, ...this.back]);
    for (const m of G.men) if (m.bot && !human(m.me)) refill(m.me);
    this.live = [];
    this.back = [];
    this.phase = G.phaseEnd ? 'end' : 'plan';
    this._limit();
    this.sync(false);
    for (const [id, gr] of grades) {
      const day = { ...res[this.index(id)], gr };
      if (id) this.send(id, ['d', day]);
      else if (this.view) { this.view.result = day; this.emit('day'); }
    }
    this.state();
    this._letIn();
  }

  /** Wartende kommen zum Zug, sobald wieder geplant wird. */
  _letIn() {
    if (this.phase !== 'plan') return;
    for (const [id, club] of [...this.waiting]) this.emit('admit', { id, club });
    this.waiting.clear();
  }

  close() { this.view = null; }
}

const unjson = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.parse(v)]));
