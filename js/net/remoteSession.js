// Sitzung eines Mitspielers: hält eine Kopie der Welt samt eigenem Bereich. Aufstellung, Taktik und Training wirken
// sofort auf diesem Gerät und werden gebündelt gemeldet; alles andere ist eine Anfrage, über die der Gastgeber entscheidet.
/* global G, setWorld */
import { applyWorld, PLAN_KEYS } from './codec.js';
import { LiveView } from './liveView.js';

const PLAN_MS = 200;

export class RemoteSession {
  constructor(id, { world, own, state }, send, emit) {
    this.id = id;
    this.send = send;
    this.emit = emit;
    this.view = null;
    this.asked = new Map();
    this.serial = 0;
    const w = { v: 1, pl: {}, clubs: [], fx: [], lg: [], cool: {}, ...own };
    setWorld(w);
    applyWorld(w, world);
    this._take(state);
  }

  _take(state) {
    this.state = state;
    this.deadline = state.left ? performance.now() + state.left * 1000 : 0;
  }

  receive([type, ...v]) {
    if (type === 'w') {
      const [shared, own] = v;
      if (own) Object.assign(G, own);
      if (shared) applyWorld(G, shared);
      this.emit('sync');
    } else if (type === 's') {
      this._take(v[0]);
      this.emit('state', v[0]);
    } else if (type === 'a') {
      const done = this.asked.get(v[0]);
      this.asked.delete(v[0]);
      done?.(v[1]);
    } else if (type === 'k') {
      this.view = new LiveView(v[0]);
      this.emit('live', this.view);
    } else if (type === 'l' || type === 'q') this.view?.receive([type, ...v]);
    else if (type === 'd' && this.view) {
      this.view.result = v[0];
      this.emit('day');
    }
  }

  // ---------------------------------------------------------------- Oberfläche

  /** Aufstellung, Taktik oder Training geändert; kurz warten, damit nicht jeder Reglerschritt verschickt wird. */
  touched() {
    clearTimeout(this.planT);
    this.planT = setTimeout(() => this._plan(), PLAN_MS);
  }

  _plan() {
    clearTimeout(this.planT);
    if (this.planT) this.send(['r', 0, 'plan', [Object.fromEntries(PLAN_KEYS.map((k) => [k, G[k]]))]]);
    this.planT = 0;
  }

  /** Anfrage mit Antwort. */
  cmd(name, args, done) {
    this._plan();                              // Reihenfolge wahren: erst die Aufstellung, dann die Anfrage
    this.asked.set(++this.serial, done);
    this.send(['r', this.serial, name, args]);
  }

  /** Anfrage ohne Antwort. */
  act(name, ...args) {
    this._plan();
    this.send(['r', 0, name, args]);
  }

  close() {
    clearTimeout(this.planT);
    this.view = null;
  }
}
