// Gruppe: verbindet den Raum im Netz mit Lobby und Liga. Der Gastgeber verwaltet Teilnehmer, Vorgaben und Start,
// Mitspieler folgen ihm. Nichts davon wird gespeichert.
//   Mitspieler → Gastgeber: hi {v,name} · me {name,club} · in · r Nummer Befehl Angaben · h
//   Gastgeber → Mitspieler: lobby {players,options,running} · start Zustand · w Änderungen · s Stand · a Nummer Ergebnis
//                           k Anpfiff · l Lage · d Spieltag vorbei · wait · stop · no Text · why Text · h
/* global G, CLUBS, SPEEDS */
import { Emitter } from '../core/emitter.js';
import { versionMark } from './codec.js';
import { HostSession } from './hostSession.js';
import { RemoteSession } from './remoteSession.js';
import { ClientRoom, HostRoom } from './room.js';

const TICK = 50;                 // Takt des Gastgebers in ms; läuft auch, wenn die Anzeige steht
const BEAT = 3000;               // Lebenszeichen in beide Richtungen
const SILENT_PEER = 25;          // Sekunden ohne Lebenszeichen, nach denen ein Mitspieler im Spiel als gegangen gilt
const SILENT_HOST = 20;
const VERSION_TEXT = 'Eure Spielversionen unterscheiden sich. Ladet beide die Seite neu und versucht es noch einmal.';
export const LIMITS = [0, 1, 2, 3, 5, 10];

const cleanName = (n) => String(n ?? '').replace(/[\p{C}<>"]/gu, '').trim().slice(0, 16) || 'Trainer';
/** Texte aus dem Netz landen in der Oberfläche; Zeichen, mit denen sich dort HTML einschleusen ließe, fallen weg. */
const plain = (msg) => JSON.parse(JSON.stringify(msg), (k, v) => (typeof v === 'string' ? v.replace(/[<>"]/g, '') : v));
const cleanClub = (c) => (Number.isInteger(c) && c >= 0 && c < CLUBS.length ? c : null);

/** Ereignisse: change · start · stop · lost {text} · notice {text} und aus der Sitzung sync · state · live · day */
export class Party extends Emitter {
  constructor() {
    super();
    this._reset();
    this.error = '';
    this.lastCode = '';
    this.me = { name: '', club: null };
  }

  _reset() {
    this.role = null;            // null | 'host' | 'client'
    this.busy = null;            // 'host' | 'join' während des Verbindungsaufbaus
    this.room = null;
    this.players = [];           // [{ id, name, club }], Gastgeber zuerst
    this.options = { sp: 2, limit: 0 };
    this.running = false;
    this.session = null;
    this.waiting = false;
    this.seen = new Map();
    this.stuck = false;
    this.stand = null;
    this.until = 0;
  }

  get active() { return !!this.role; }
  get code() { return this.room?.code || ''; }
  get id() { return this.room?.id ?? 0; }
  get link() { return `${location.origin}${location.pathname}?room=${this.code}`; }
  get open() { return !!this.room && !this.room.closed; }

  // ---------------------------------------------------------------- Verbindung

  async host() {
    const room = await this._connect('host', () => HostRoom.create());
    if (!room) return;
    this.players = [{ id: 0, name: cleanName(this.me.name), club: this.me.club }];
    this._listen(room);
    this.emit('change');
  }

  _listen(room) {
    room.on('close', ({ id }) => this._gone(id));
    room.on('message', ({ id, msg }) => this._fromClient(id, msg));
  }

  /** Nach einem Abriss öffnet der Gastgeber den Raum unter demselben Code neu; die Liga läuft bei ihm weiter. */
  async reopen() {
    if (this.role !== 'host' || this.open || this.busy) return;
    this.busy = 'host';
    this.emit('change');
    let room = null;
    try {
      room = await HostRoom.create(this.lastCode);
    } catch (err) {
      this.emit('notice', { text: err.message });
    }
    if (!this.role) { room?.destroy(); return; }
    this.busy = null;
    if (room) {
      this.room = room;
      this.lastCode = room.code;
      this._listen(room);
      room.on('lost', ({ reason }) => this._lost(reason));
    }
    this.emit('change');
  }

  async join(code) {
    const room = await this._connect('join', () => ClientRoom.join(code));
    if (!room) return;
    room.on('message', ({ msg }) => this._fromHost(msg));
    room.send(['hi', { v: versionMark(), name: this.me.name }]);
    this.emit('change');
  }

  async _connect(kind, open) {
    this.leave();
    this.error = '';
    this.busy = kind;
    const ticket = this.ticket = {};
    this.emit('change');
    let room = null, error = '';
    try {
      room = await open();
    } catch (err) {
      error = err.message;
    }
    // Zwischendurch abgebrochen: die späte Verbindung gleich wieder schließen
    if (this.ticket !== ticket) { room?.destroy(); return null; }
    this.busy = null;
    if (!room) {
      this.error = error;
      this.emit('change');
      return null;
    }
    this.role = kind === 'host' ? 'host' : 'client';
    this.room = room;
    this.lastCode = room.code;
    this.heard = performance.now();
    room.on('lost', ({ reason }) => this._lost(reason));
    this.beatT = setInterval(() => this._beat(), BEAT);
    return room;
  }

  /** Raum verlassen oder schließen; bricht auch einen laufenden Verbindungsaufbau ab. */
  leave() {
    this.ticket = null;
    clearInterval(this.beatT);
    clearInterval(this.tickT);
    clearTimeout(this.meTimer);
    this.room?.destroy();
    this.session?.close();
    this._reset();
  }

  _lost(reason) {
    if (this.role === 'host' && this.session) {
      // Der Gastgeber spielt allein weiter und kann den Raum neu öffnen
      for (const p of this.players.slice(1)) this.session.leave(p.id);
      this.players.length = 1;
      this.seen.clear();
      this.emit('notice', { text: 'Die Verbindung zum Vermittler ist abgerissen. Unter „Raum“ kannst du ihn neu öffnen.' });
      this.emit('change');
      return;
    }
    const text = reason === 'hostleft' ? 'Der Gastgeber hat den Raum verlassen. Die Liga ist beendet.'
      : this.role === 'host' ? 'Die Verbindung zum Vermittler ist abgerissen, der Raum ist geschlossen.' : 'Die Verbindung zum Gastgeber ist abgerissen.';
    this._drop(text);
  }

  _drop(text) {
    this.leave();
    this.error = text;
    this.emit('lost', { text });
  }

  // ---------------------------------------------------------------- Eigene Angaben

  /** Name geändert; kurz warten, damit nicht jeder Buchstabe verschickt wird. */
  setName(name) {
    this.me.name = name;
    clearTimeout(this.meTimer);
    if (this.active) this.meTimer = setTimeout(() => this._me(), 250);
  }

  setClub(club) {
    this.me.club = club;
    this._me();
  }

  _me() {
    if (!this.open) return;
    if (this.role === 'client') this.room.send(['me', this.me]);
    else this._person(0, this.me);
  }

  setOption(k, v) {
    if (this.role !== 'host') return;
    this.options[k] = v;
    this.session?.setOption(k, v);
    this._share();
  }

  // ---------------------------------------------------------------- Gastgeber

  _person(id, { name, club }) {
    const p = this.players.find((q) => q.id === id), base = cleanName(name);
    let wish = base;
    // Gleiche Namen unterscheidbar machen
    for (let n = 2; this.players.some((q) => q !== p && q.name === wish); n++) wish = `${base.slice(0, 13)} ${n}`;
    const want = cleanClub(club), taken = want !== null && this.players.some((q) => q !== p && q.club === want);
    if (this.session && this.session.index(id) >= 0) return;        // in der Liga stehen Name und Verein fest
    if (p) Object.assign(p, { name: wish, club: taken ? p.club : want });
    else this.players.push({ id, name: wish, club: taken ? null : want });
    this._share();
  }

  _share() {
    const { players, options, running } = this;
    const clubs = this.session ? G.humans.map((h) => h.c) : [];
    const away = this.session ? G.men.filter((m) => m.bot && !m.sacked && !clubs.includes(m.me)).map((m) => [m.mgr, m.me]) : [];
    if (this.open) this.room.broadcast(['lobby', { players, options, running, clubs, away }]);
    this.emit('change');
  }

  _fromClient(id, msg) {
    if (!Array.isArray(msg)) return;
    this.seen.set(id, performance.now());
    const [type, data] = msg, p = this.players.find((q) => q.id === id);
    if (type === 'hi' && !p) {
      if (data?.v !== versionMark()) {
        this.room.send(id, ['no', VERSION_TEXT]);
        setTimeout(() => this.room?.kick(id), 600);
        return;
      }
      // Dieselbe Person mit neuer Verbindung, während die alte noch als offen gilt: alte zuerst schließen
      const name = cleanName(data.name), old = this.players.find((q) => q.id && q.name === name && performance.now() - (this.seen.get(q.id) ?? 0) > 2 * BEAT);
      if (old) { this.room.kick(old.id); this._gone(old.id); }
      this._person(id, { name, club: null });
    } else if (!p) return;
    else if (type === 'me' && data) this._person(id, data);
    else if (type === 'in') this._admit(id);
    else if (type === 'r' && this.session) {
      const res = this.session.request(id, msg[2], msg[3]);
      if (msg[1]) this.room.send(id, ['a', msg[1], res]);
    }
  }

  _admit(id) {
    const p = this.players.find((q) => q.id === id);
    if (!p || !this.session) return;
    const why = this.session.join(id, p.name, p.club), i = this.session.index(id);
    if (why) this.room.send(id, ['why', why]);
    else if (i >= 0) { p.club = this.session.manager(i).me; this._share(); }
  }

  _gone(id) {
    this.seen.delete(id);
    const p = this.players.find((q) => q.id === id);
    if (!p) return;
    this.players = this.players.filter((q) => q !== p);
    if (this.session) {
      const played = this.session.index(id) >= 0;
      this.session.leave(id);
      if (played) this.emit('notice', { text: `${p.name} ist gegangen. Der Computer übernimmt.` });
    }
    this._share();
  }

  kick(id) {
    if (this.role === 'host' && id) this.room?.kick(id);
  }

  get canStart() { return this.role === 'host' && !this.running && this.players.every((p) => p.club !== null); }

  /** Startet die Liga für alle im Raum. */
  launch() {
    if (!this.canStart) return;
    this.running = true;
    const send = (id, msg) => { if (this.open) this.room.send(id, msg); };
    this.session = new HostSession(this.players, this.options, send, (kind, data) => {
      if (kind === 'admit') { if (this.players.some((p) => p.id === data.id)) setTimeout(() => this._admit(data.id)); } else this._relay(kind, data);
    });
    this.last = performance.now();
    this.tickT = setInterval(() => {
      const now = performance.now(), dt = Math.min(1.5, (now - this.last) / 1000);
      this.last = now;
      this.session?.advance(dt);
    }, TICK);
    this._share();
    this.emit('start');
    this.session.state();
  }

  _relay(kind, data) {
    if (kind === 'state') this._stand(data);
    this.emit(kind, data);
  }

  /** Stand der Runde; until ist das Ende der Bedenkzeit auf der Uhr dieses Geräts. */
  _stand(s) {
    this.stand = s;
    this.until = s.left ? performance.now() + s.left * 1000 : 0;
  }

  // ---------------------------------------------------------------- Mitspieler

  _fromHost(raw) {
    if (!Array.isArray(raw)) return;
    const msg = plain(raw);
    this.heard = performance.now();
    if (this.stuck) { this.stuck = false; this.emit('change'); }
    const [type, data] = msg;
    if (type === 'lobby') {
      Object.assign(this, data);
      const p = this.players.find((q) => q.id === this.id);
      if (p) this.me.club = p.club;
      this.emit('change');
    } else if (type === 'start') {
      const { room } = this;
      this.waiting = false;
      this.running = true;
      this._stand(data.state);
      this.session = new RemoteSession(room.id, data, (m) => room.send(m), (kind, d) => this._relay(kind, d));
      this.emit('start');
    } else if (type === 'wait') {
      this.waiting = true;
      this.emit('change');
    } else if (type === 'why') this.emit('notice', { text: String(data) });
    else if (type === 'no') this._drop(String(data));
    else this.session?.receive(msg);
  }

  /** In die laufende Liga einsteigen. */
  enter() { this.room.send(['in']); }

  // ---------------------------------------------------------------- Überwachung

  /** Lebenszeichen. Getrennt wird nur während eines Spiels; beim Planen darf ein Gerät auch einmal schlafen. */
  _beat() {
    if (!this.open) return;
    const now = performance.now(), live = this.stand?.phase === 'live' && !!this.session;
    if (this.role === 'client') {
      this.room.send(['h']);
      const s = (now - this.heard) / 1000;
      if (live && s > SILENT_HOST) this._lost('silent');
      else if (s > 8 && !this.stuck) { this.stuck = true; this.emit('change'); }
      return;
    }
    this.room.broadcast(['h']);
    for (const p of this.players.slice(1)) {
      const s = (now - (this.seen.get(p.id) ?? now)) / 1000;
      if (live && s > SILENT_PEER) { this.room.kick(p.id); this._gone(p.id); }
    }
  }
}
