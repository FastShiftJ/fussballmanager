'use strict';
/* Animierte Spielansicht von oben (Canvas) und Begleittexte */

const REDUCED = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const SPEEDS = [.5, 1, 2, 3, 5, 9, 18];
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const cdist = (a, b) => { const x = rgb(a), y = rgb(b); return Math.sqrt(2 * (x[0] - y[0]) ** 2 + 4 * (x[1] - y[1]) ** 2 + 3 * (x[2] - y[2]) ** 2); };
const lum = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const onCol = h => lum(h) > .32 ? '#14160f' : '#ffffff';
/* Trikots so wählen, dass man die Teams unterscheiden kann */
function kits(h, a) {
  const H = { b: h.c1, s: h.c2 }; let A = { b: a.c1, s: a.c2 };
  if (cdist(H.b, A.b) < 260) A = { b: a.c2, s: a.c1 }; if (cdist(H.b, A.b) < 260) A = lum(H.b) > .4 ? { b: '#1b1e26', s: '#ffffff' } : { b: '#ffffff', s: '#1b1e26' };
  return [H, A];
}
const SKIN = ['#f1c9a5', '#e0ac7e', '#c68642', '#8d5524', '#5c3a1e'], HAIR = ['#1d1410', '#3b2417', '#6b4423', '#c9a25a', '#8a8a8a', '#a8431f'];

class PitchView {
  constructor(canvas, match, clubs) { this.c = canvas; this.g = canvas.getContext('2d'); this.setMatch(match, clubs); this.trail = []; this.flash = null; this.size(); }
  setMatch(m, clubs) { this.m = m; this.kit = kits(clubs[0], clubs[1]); this.seg = null; this.t = 0; this.pos = new Map(); this.b = { x: 52.5, y: 34, h: 0 }; this.trail = []; }
  size() {
    const r = this.c.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2), w = Math.max(200, r.width), h = Math.max(150, r.height); if (this.w === w && this.h === h) return;
    this.w = w; this.h = h; this.d = d; this.c.width = w * d; this.c.height = h * d; this.port = h > w * 1.05;
    const pw = this.port ? W : L, ph = this.port ? L : W, mg = 5.5; this.k = Math.min(w / (pw + mg * 2), h / (ph + mg * 2)); this.ox = (w - pw * this.k) / 2; this.oy = (h - ph * this.k) / 2; this.bg = null;
  }
  /* Feldkoordinaten -> Bildschirm; Seitenwechsel zur Halbzeit */
  xy(x, y) { if (this.m.half === 2 && !this.noflip) { x = L - x; y = W - y; } return this.port ? [this.ox + y * this.k, this.oy + (L - x) * this.k] : [this.ox + x * this.k, this.oy + y * this.k]; }
  background() {
    const cv = document.createElement('canvas'); cv.width = this.c.width; cv.height = this.c.height; const g = cv.getContext('2d'), k = this.k; g.scale(this.d, this.d);
    // Ränge ringsum mit Zuschauern
    g.fillStyle = '#20302a'; g.fillRect(0, 0, this.w, this.h); const cols = [this.kit[0].b, this.kit[0].b, this.kit[0].s, '#d9d2c5', '#8b8f8c', '#3c4a44', this.kit[1].b]; let seed = 7; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const st = Math.max(5, k * 1.05); for (let y = st / 2; y < this.h; y += st) for (let x = st / 2; x < this.w; x += st) { if (R() < .16) continue; g.fillStyle = cols[Math.floor(R() * cols.length)]; g.globalAlpha = .5 + R() * .4; g.beginPath(); g.arc(x + R() * 2, y + R() * 2, st * .3, 0, 7); g.fill(); } g.globalAlpha = 1;
    const T = (x, y) => this.port ? [this.ox + y * k, this.oy + (L - x) * k] : [this.ox + x * k, this.oy + y * k];
    const box = (x0, y0, x1, y1, f) => { const [a, b] = T(x0, y0), [c, d] = T(x1, y1); g[f](Math.min(a, c), Math.min(b, d), Math.abs(c - a), Math.abs(d - b)); };
    g.fillStyle = 'rgba(0,0,0,.35)'; box(-4.6, -4.6, L + 4.6, W + 4.6, 'fillRect'); g.fillStyle = '#ff7a1a'; box(-4.2, -4.2, L + 4.2, W + 4.2, 'fillRect'); g.fillStyle = '#2a7d43'; box(-3.6, -3.6, L + 3.6, W + 3.6, 'fillRect');
    for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? '#2f8a4b' : '#287a41'; box(i * 7.5, -3.6, (i + 1) * 7.5, W + 3.6, 'fillRect'); }
    const lg = g.createRadialGradient(this.w * .35, this.h * .25, 10, this.w * .5, this.h * .5, Math.max(this.w, this.h) * .7); lg.addColorStop(0, 'rgba(255,255,220,.16)'); lg.addColorStop(1, 'rgba(0,20,10,.28)'); g.fillStyle = lg; box(-3.6, -3.6, L + 3.6, W + 3.6, 'fillRect');
    g.strokeStyle = 'rgba(255,255,255,.82)'; g.lineWidth = Math.max(1, k * .16); box(0, 0, L, W, 'strokeRect'); box(0, 13.85, 16.5, 54.15, 'strokeRect'); box(L - 16.5, 13.85, L, 54.15, 'strokeRect'); box(0, 24.85, 5.5, 43.15, 'strokeRect'); box(L - 5.5, 24.85, L, 43.15, 'strokeRect');
    const ln = (x0, y0, x1, y1) => { g.beginPath(); g.moveTo(...T(x0, y0)); g.lineTo(...T(x1, y1)); g.stroke(); }; ln(52.5, 0, 52.5, W);
    const arc = (x, y, r, a, b) => { g.beginPath(); for (let i = 0; i <= 30; i++) { const w = a + (b - a) * i / 30, p = T(x + Math.cos(w) * r, y + Math.sin(w) * r); i ? g.lineTo(...p) : g.moveTo(...p); } g.stroke(); };
    arc(52.5, 34, 9.15, 0, 6.2832); arc(11, 34, 9.15, -.925, .925); arc(L - 11, 34, 9.15, 2.217, 4.066); for (const [x, y, a] of [[0, 0, 0], [L, 0, 1.5708], [L, W, 3.1416], [0, W, 4.7124]]) arc(x, y, 1, a, a + 1.5708);
    g.fillStyle = '#fff'; for (const [x, y] of [[52.5, 34], [11, 34], [L - 11, 34]]) { g.beginPath(); g.arc(...T(x, y), k * .25, 0, 7); g.fill(); }
    // Tore mit Netz
    g.fillStyle = 'rgba(255,255,255,.22)'; box(-2.2, 30.34, 0, 37.66, 'fillRect'); box(L, 30.34, L + 2.2, 37.66, 'fillRect'); g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = .7; for (let i = 0; i <= 8; i++) { const y = 30.34 + i * .915; ln(-2.2, y, 0, y); ln(L, y, L + 2.2, y); } for (let i = 1; i < 3; i++) { ln(-i * .75, 30.34, -i * .75, 37.66); ln(L + i * .75, 30.34, L + i * .75, 37.66); }
    g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.5, k * .24); box(-2.2, 30.34, 0, 37.66, 'strokeRect'); box(L, 30.34, L + 2.2, 37.66, 'strokeRect'); this.bg = cv;
  }
  play(seg) { this.seg = seg; this.t = 0; }
  /* dt in Ansichtssekunden, real in echten Sekunden */
  frame(dt, real) {
    this.size(); if (!this.bg) this.background(); const s = this.seg; if (s) this.t = Math.min(s.dur, this.t + dt); const f = s ? this.t / s.dur : 1, e = 1 - Math.exp(-Math.max(dt * 9, real * 5));
    const g = this.g; g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.bg, 0, 0); g.scale(this.d, this.d); const z = clamp(this.k * 1.6, 8, 17), pl = [];
    for (const sd of this.m.s) for (const m of sd.on) {
      const tx = m.px + (m.x - m.px) * f, ty = m.py + (m.y - m.py) * f; let v = this.pos.get(m); if (!v) { v = { x: tx, y: ty, a: sd.i ? Math.PI : 0, r: 0 }; this.pos.set(m, v); }
      const ox = v.x, oy = v.y; v.x += (tx - v.x) * e; v.y += (ty - v.y) * e; const dx = v.x - ox, dy = v.y - oy, sp = Math.hypot(dx, dy); v.r += sp * 1.6; v.sp = sp / Math.max(dt, .001);
      const want = sp > .01 && v.sp > 1 ? Math.atan2(dy, dx) : Math.atan2(this.b.y - v.y, this.b.x - v.x); let da = want - v.a; while (da > Math.PI) da -= 6.2832; while (da < -Math.PI) da += 6.2832; v.a += da * Math.min(1, real * 9); pl.push([m, sd, v]);
    }
    // Ball
    const b = this.b; b.h = 0; if (s) {
      const q = s.ball, hv = this.m.h && this.pos.get(this.m.h); let x = q.x0 + (q.x1 - q.x0) * f, y = q.y0 + (q.y1 - q.y0) * f;
      if ((q.k === 'run' || q.k === 'tackle') && hv) { x = hv.x + Math.cos(hv.a) * .9; y = hv.y + Math.sin(hv.a) * .9; const n = Math.min(1, e * 1.5); b.x += (x - b.x) * n; b.y += (y - b.y) * n; } else { b.x = x; b.y = y; b.h = (q.arc || 0) * 4 * f * (1 - f); }
    }
    const [bx, by] = this.xy(b.x, b.y); if (s && s.ball.k === 'shot') this.trail.push([bx, by - b.h * this.k * .5]); else this.trail.shift(); if (this.trail.length > 14) this.trail.shift();
    if (!s || s.ball.k !== 'shot') this.trail.length = Math.min(this.trail.length, 8);
    pl.sort((p, q) => this.xy(p[2].x, p[2].y)[1] - this.xy(q[2].x, q[2].y)[1]);
    for (const [m, sd, v] of pl) this.player(g, m, this.kit[sd.i], v, z, m === this.m.h, sd);
    if (this.trail.length > 1) { g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = z * .16; g.beginPath(); this.trail.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); }
    const r = z * .27 * (1 + b.h * .06); g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(bx + b.h * this.k * .25 + 1, by + b.h * this.k * .15 + 1.5, r, r * .75, 0, 0, 7); g.fill(); const Y = by - b.h * this.k * .5;
    g.fillStyle = '#fff'; g.strokeStyle = '#1a1a1a'; g.lineWidth = .8; g.beginPath(); g.arc(bx, Y, r, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#222'; g.beginPath(); g.arc(bx + r * .1, Y - r * .1, r * .34, 0, 7); g.fill();
    const h = this.m.h, hv = h && this.pos.get(h); if (hv && !this.plain) { const [x, y] = this.xy(hv.x, hv.y); g.font = `600 ${Math.max(12, z * 1.05)}px "Sofia Sans Extra Condensed",sans-serif`; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(8,30,18,.8)'; g.fillStyle = '#fff'; const n = h.p.ln, yy = y - z * 1.25 < 14 ? y + z * 2.1 : y - z * 1.25; g.strokeText(n, x, yy); g.fillText(n, x, yy); }
  }
  player(g, m, kit, v, z, has, sd) {
    const [x, y] = this.xy(v.x, v.y); let a = v.a; if (this.m.half === 2 && !this.noflip) a += Math.PI; if (this.port) a -= Math.PI / 2; const st = Math.sin(v.r * 1.7) * Math.min(1, v.sp / 4) * z * .34, gk = m.pos === 'TW', body = gk ? (sd.i ? '#c8f03c' : '#ffd23f') : kit.b, slv = gk ? '#1f2a24' : kit.s, lk = m.p.look;
    g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(x + z * .28, y + z * .34, z * .74, z * .5, .3, 0, 7); g.fill();
    if (has) { g.strokeStyle = '#ff7a1a'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, z * 1.02, 0, 7); g.stroke(); }
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = '#16181c'; g.beginPath(); g.ellipse(st, -z * .24, z * .3, z * .15, 0, 0, 7); g.ellipse(-st, z * .24, z * .3, z * .15, 0, 0, 7); g.fill(); // Schuhe
    g.fillStyle = SKIN[lk % 5]; g.beginPath(); g.arc(-st * .6 + z * .1, -z * .74, z * .17, 0, 7); g.arc(st * .6 + z * .1, z * .74, z * .17, 0, 7); g.fill(); // Hände
    g.fillStyle = slv; g.beginPath(); g.ellipse(0, 0, z * .36, z * .76, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = .8; g.stroke();
    g.fillStyle = body; g.beginPath(); g.ellipse(0, 0, z * .4, z * .54, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,.14)'; g.beginPath(); g.ellipse(-z * .14, 0, z * .22, z * .46, 0, 0, 7); g.fill();
    g.fillStyle = SKIN[lk % 5]; g.beginPath(); g.arc(z * .08, 0, z * .28, 0, 7); g.fill(); g.fillStyle = HAIR[(lk >> 3) % 6]; g.beginPath(); g.arc(0, 0, z * .27, 1.1, 5.18); g.fill(); g.restore();
    if (m.yel || m.inj) { g.fillStyle = m.inj ? '#fff' : '#ffd60a'; g.fillRect(x + z * .6, y - z * 1, z * .32, z * .44); if (m.inj) { g.fillStyle = '#d3202e'; g.fillRect(x + z * .71, y - z * .95, z * .1, z * .34); g.fillRect(x + z * .64, y - z * .83, z * .24, z * .1); } }
    if (!this.plain && z > 6) { g.font = `700 ${Math.max(9.5, z * .8)}px "Sofia Sans Extra Condensed",sans-serif`; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.88)'; g.fillText(m.p.no, x, y + z * 1.62); }
  }
}

/* ---------- Texte zum Spiel ---------- */
const TXT = {
  goal: { box: ['Tor! {p} schiebt überlegt ein.', 'Tor! {p} trifft aus kurzer Distanz.', 'Tor! {p} lässt dem Torwart keine Chance.'], far: ['Traumtor! {p} zieht aus der Ferne ab und trifft.', 'Tor! {p} nimmt aus der zweiten Reihe Maß.'], head: ['Tor! {p} köpft wuchtig ein.', 'Tor! {p} steigt am höchsten und nickt ein.'], pen: ['Tor! {p} verwandelt den Elfmeter sicher.'], fk: ['Tor! {p} zirkelt den Freistoß ins Netz.'] },
  save: ['{q} hält den Schuss von {p}.', '{p} zieht ab, {q} ist zur Stelle.', '{q} pariert gegen {p}.'], miss: ['{p} schießt vorbei.', '{p} verzieht.', 'Der Abschluss von {p} geht drüber.'], post: ['Pfosten! {p} hat Pech.'], block: ['Schuss von {p} geblockt.'],
  pensave: ['{q} hält den Elfmeter von {p}!'], penmiss: ['{p} verschießt den Elfmeter!'], foul: ['Foul von {p} an {q}.'], yellow: ['Gelb für {p}.'], red: ['Rot für {p}!'], pen: ['Elfmeter! {p} wurde gefoult.'], corner: ['Ecke, {p} tritt an.'], offside: ['{p} steht im Abseits.'],
  inj: ['{p} hat sich verletzt.'], sub: ['Wechsel: {p} kommt für {q}.'], ht: ['Halbzeit.'], ft: ['Schlusspfiff!'],
};
const BIG = { goal: 1, yellow: 1, red: 1, pen: 1, pensave: 1, penmiss: 1, inj: 1, sub: 1, ht: 1, ft: 1, post: 1 };
function eventText(e) { let t = TXT[e.t]; if (!t) return ''; if (e.t === 'goal') t = t[e.how]; if (e.t === 'red' && e.second) return `Gelb-Rot für ${pname(e.p.p)}!`; const i = (e.mn + (e.p ? e.p.id : 0)) % t.length; let s = t[i].replace('{p}', () => pname(e.p.p)).replace('{q}', () => e.q ? pname(e.q.p) : ''); if (e.t === 'goal' && e.q) s += ` Vorlage: ${sname(e.q.p)}.`; return s; }

/* ---------- Ton ---------- */
const Snd = {
  on: true, ac: null,
  init() { try { this.ac = this.ac || new (window.AudioContext || window.webkitAudioContext)(); this.ac.resume().catch(() => {}); } catch (e) { this.ac = null; } },
  whistle(n = 1) { if (!this.on || !this.ac) return; const c = this.ac; for (let i = 0; i < n; i++) { const t = c.currentTime + i * .32, o = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(), g = c.createGain(); o.type = 'square'; o.frequency.value = 2350; l.frequency.value = 38; lg.gain.value = 140; l.connect(lg).connect(o.frequency); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.035, t + .02); g.gain.setValueAtTime(.035, t + (i === n - 1 ? .34 : .16)); g.gain.linearRampToValueAtTime(0, t + (i === n - 1 ? .42 : .22)); o.connect(g).connect(c.destination); o.start(t); l.start(t); o.stop(t + .5); l.stop(t + .5); } },
  crowd(v = .16, d = 2.6) { if (!this.on || !this.ac) return; const c = this.ac, n = c.sampleRate * d, b = c.createBuffer(1, n, c.sampleRate), a = b.getChannelData(0); let y = 0; for (let i = 0; i < n; i++) { y = y * .93 + (Math.random() * 2 - 1) * .07; a[i] = y * 6; } const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = b; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = .6; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .25); g.gain.linearRampToValueAtTime(0, t + d); s.connect(f).connect(g).connect(c.destination); s.start(); },
};
