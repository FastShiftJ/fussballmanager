// Übertragungsformat: Spieler als Wertelisten, Spielzüge als Zahlenlisten, Ereignisse mit Nummern statt Objekten.
// Die Spielregeln (Match, FORMATIONS, G ...) stammen aus den normalen Skripten und sind hier als Globale sichtbar.
/* global G, CLUBS, FORMATIONS, FORM_KEYS, TACTICS, CMD, MGR_KEYS, WEEKS, rosterChanged */

/** Muss bei Gastgeber und Mitspielern gleich sein. Bei jeder Änderung am Protokoll erhöhen. */
export const PROTOCOL = 2;

/** Kurzfassung der Spielversion; unterschiedliche Stände würden Vereine, Formationen oder Befehle vertauschen. */
export const versionMark = () => [PROTOCOL, CLUBS.length, FORM_KEYS.length, TACTICS.length, Object.keys(CMD).length, WEEKS].join('.');

const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;

// ---------------------------------------------------------------- Spieler

const S_KEYS = ['m', 'st', 'g', 'a', 'y', 'r', 'n', 'cs'];
const same = { out: (v) => v ?? 0, in: (v) => v };
const tenth = { out: r1, in: (v) => v };
const FIELDS = [
  ['fn', same], ['ln', same], ['age', same], ['pos', same], ['cl', same],
  ['a', { out: (a) => a.map(r1), in: (v) => v }],
  ['pot', tenth], ['fit', tenth], ['mor', tenth],
  ['inj', { out: (i) => (i ? [i.n, i.w] : 0), in: (v) => (v ? { n: v[0], w: v[1] } : null) }],
  ['sus', same], ['yc', same], ['ct', same], ['wage', same], ['no', same], ['tl', same], ['ex', same], ['look', same],
  ['s', { out: (s) => S_KEYS.map((k) => s[k]), in: (v) => Object.fromEntries(S_KEYS.map((k, i) => [k, v[i]])) }],
  ['c', { out: (c) => [c.m, c.g], in: (v) => ({ m: v[0], g: v[1] }) }],
  ['last', same],
];

const packPlayer = (p) => FIELDS.map(([k, f]) => JSON.stringify(f.out(p[k])));

const packClub = (c) => JSON.stringify({ ...c, rep: r1(c.rep) });

/** Merkt sich den zuletzt verschickten Stand der gemeinsamen Welt und liefert nur, was sich seitdem geändert hat. */
export class WorldSync {
  constructor() {
    this.pl = new Map();
    this.rest = new Map();
  }

  _shared() {
    const out = [];
    G.clubs.forEach((c, i) => out.push([`c${i}`, packClub(c)]));
    G.fx.forEach((l, i) => l.forEach((day, d) => out.push([`f${i}.${d}`, JSON.stringify(day)])));
    for (const k of ['season', 'md', 'lg', 'phaseEnd', 'humans', 'cup']) out.push([k, JSON.stringify(G[k] ?? null)]);
    return out;
  }

  /** Änderungen als { p: [[id, Feld, Wert, …]], n: [[id, alle Werte]], x: [entfernte], k: { Schlüssel: Wert } } oder null. */
  diff() {
    const p = [], n = [], x = [], k = {};
    for (const id in G.pl) {
      const now = packPlayer(G.pl[id]), was = this.pl.get(id);
      this.pl.set(id, now);
      if (!was) n.push(`[${id},[${now}]]`);
      else {
        let line = '';
        for (let i = 0; i < now.length; i++) if (now[i] !== was[i]) line += `,${i},${now[i]}`;
        if (line) p.push(`[${id}${line}]`);
      }
    }
    if (this.pl.size > Object.keys(G.pl).length) for (const id of [...this.pl.keys()]) if (!(id in G.pl)) { x.push(+id); this.pl.delete(id); }
    let any = p.length + n.length + x.length;
    for (const [key, v] of this._shared()) if (this.rest.get(key) !== v) { this.rest.set(key, v); k[key] = JSON.parse(v); any++; }
    return any ? { p: JSON.parse(`[${p}]`), n: JSON.parse(`[${n}]`), x, k } : null;
  }

  /** Vollständiger Stand, passend zum zuletzt verschickten. */
  full() {
    return {
      p: [], x: [], n: [...this.pl].map(([id, v]) => [+id, JSON.parse(`[${v}]`)]),
      k: Object.fromEntries([...this.rest].map(([key, v]) => [key, JSON.parse(v)])),
    };
  }
}

/** Übernimmt Änderungen der Welt beim Mitspieler. Bestehende Spielerobjekte bleiben erhalten. */
export function applyWorld(w, d) {
  for (const id of d.x) delete w.pl[id];
  for (const [id, v] of d.n) {
    const p = { id };
    FIELDS.forEach(([k, f], i) => { p[k] = f.in(v[i]); });
    w.pl[id] = p;
  }
  for (const [id, ...list] of d.p) {
    const p = w.pl[id];
    if (p) for (let i = 0; i < list.length; i += 2) { const [k, f] = FIELDS[list[i]]; p[k] = f.in(list[i + 1]); }
  }
  for (const key in d.k) {
    const v = d.k[key], club = /^c(\d+)$/.exec(key), day = /^f(\d)\.(\d+)$/.exec(key);
    if (club) w.clubs[+club[1]] = v;
    else if (day) (w.fx[+day[1]] ||= [])[+day[2]] = v;
    else w[key] = v;
  }
  rosterChanged();
}

// ---------------------------------------------------------------- Bereich eines Trainers

export const OWN_KEYS = [...'me mgr form tac auto xi bench train talk fin board offers youth sacked jobs news hist end lastRes press'.split(' '), 'deals'];
export const PLAN_KEYS = ['form', 'tac', 'auto', 'xi', 'bench', 'train'];

/** Felder eines Trainers als JSON je Schlüssel. m ist G oder ein Eintrag aus G.men. */
export function packManager(m) {
  const out = {};
  for (const k of OWN_KEYS) {
    let v = k === 'deals' ? G.deals.filter((d) => d.from === m.me || d.to === m.me) : m[k];
    if (k === 'offers') v = v.map(({ max, ...o }) => o);        // die Schmerzgrenze bleibt beim Gastgeber
    if (k === 'board' && v) v = { ...v, conf: r3(v.conf) };
    out[k] = JSON.stringify(v ?? null);
  }
  return out;
}

// ---------------------------------------------------------------- Laufendes Spiel

const BALLS = ['dead', 'run', 'tackle', 'pass', 'air', 'shot'];
const ST_KEYS = ['sh', 'sot', 'xg', 'pos', 'pa', 'pok', 'co', 'fo', 'of', 'ye', 're', 'tk'];
const dm = (v) => Math.round(v * 10);

export const packStats = (m) => m.s.map((s) => ST_KEYS.map((k) => Math.round(s.st[k] * 100) / 100));
export const unpackStats = (v) => Object.fromEntries(ST_KEYS.map((k, i) => [k, v[i]]));
export const packFit = (m) => m.s.map((s) => [...s.on, ...s.bench].map((q) => Math.round(q.fit)));

/** Wer steht wo auf dem Platz, wer sitzt auf der Bank. */
export const packSide = (s) => [FORM_KEYS.indexOf(s.form), s.subs, s.on.map((q) => [q.id, q.k, q.yel, q.inj ? 1 : 0, dm(q.x), dm(q.y)]), s.bench.map((q) => q.id), s.off.map((q) => q.id)];
/** Dasselbe ohne Laufwege: ändert sich nur bei Wechseln, Karten, Verletzungen und Umstellungen. */
export const sideMark = (s) => `${s.form}|${s.subs}|${s.on.map((q) => `${q.id}.${q.k}.${q.yel}.${q.inj ? 1 : 0}`)}|${s.bench.map((q) => q.id)}`;

export const packEvent = (e) => [e.t, e.min, e.mn, e.s, e.p?.id || 0, e.q?.id || 0, e.sc[0], e.sc[1], e.how || 0, e.second ? 1 : 0];

/** find liefert den Spieler im Spiel zu einer Nummer. */
export const unpackEvent = ([t, min, mn, s, p, q, h, a, how, second], find) => ({ t, min, mn, s, p: find(p), q: find(q), sc: [h, a], how, second: !!second });

/** Ein Spielzug: Beginn und Länge in Sekunden seit Anpfiff, Ball, Ereignisse und neue Position aller Spieler. */
export function packMove(m, g, at, len) {
  const b = g.ball, pos = [];
  for (const s of m.s) for (const q of s.on) pos.push(dm(q.x), dm(q.y));
  return ['m', r3(at), r3(len), r3(g.dur), BALLS.indexOf(b.k), b.arc || 0, dm(b.x0), dm(b.y0), dm(b.x1), dm(b.y1), g.h?.id || 0, g.goal ?? -1, m.half, Math.round(m.clock), g.ev.map(packEvent), pos];
}

export function unpackMove([, at, len, dur, k, arc, x0, y0, x1, y1, h, goal, half, clock, ev, pos]) {
  return { at, len, dur, h, half, clock, ev, pos, goal: goal < 0 ? undefined : goal, ball: { k: BALLS[k], arc, x0: x0 / 10, y0: y0 / 10, x1: x1 / 10, y1: y1 / 10 } };
}
