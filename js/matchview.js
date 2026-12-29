'use strict';
/* Animierte Spielansicht von oben (Canvas) und Begleittexte */

const REDUCED = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const SPEEDS = [.5, 1, 2, 3, 5, 9, 18];
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const cdist = (a, b) => { const x = rgb(a), y = rgb(b); return Math.sqrt(2 * (x[0] - y[0]) ** 2 + 4 * (x[1] - y[1]) ** 2 + 3 * (x[2] - y[2]) ** 2); };
const lum = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const onCol = h => lum(h) > .32 ? '#14160f' : '#ffffff';
/* Trikots so wählen, dass man die Teams unterscheiden kann: untereinander, vom Rasen und auch dann, wenn beide
   dieselben zwei Farben tragen (Gelb mit schwarzen Ärmeln gegen Schwarz mit gelben Ärmeln). */
const GRASS = '#2c8147', GKS = ['#ffd23f', '#c8f03c', '#ff5fa2', '#3fc4ff', '#c58bff', '#f2f2f2'];
function kits(h, a) {
  const H = { b: h.c1, s: h.c2 }, far = c => cdist(H.b, c) > 270 && cdist(GRASS, c) > 150; let A = [{ b: a.c1, s: a.c2 }, { b: a.c2, s: a.c1 }, { b: '#ffffff', s: a.c1 }, { b: '#1b1e26', s: '#ffffff' }, { b: '#ffffff', s: '#1b1e26' }].find(k => far(k.b)) || { b: '#ffffff', s: '#1b1e26' };
  if (cdist(A.s, H.b) < 200 && cdist(A.b, H.s) < 200) A = { b: A.b, s: lum(A.b) > .4 ? '#c9ced6' : '#6d7686' };
  const best = no => GKS.map(c => [Math.min(cdist(c, H.b), cdist(c, A.b), cdist(c, no)), c]).sort((x, y) => y[0] - x[0])[0][1]; H.gk = best(GRASS); A.gk = best(H.gk);
  return [H, A];
}
const BALLS2D = [['#ffffff', '#222222'], ['#ff7a1a', '#3a1500'], ['#e6ff3d', '#46560a'], ['#f3c94b', '#7a5200']];
const SKIN = ['#f1c9a5', '#e0ac7e', '#c68642', '#8d5524', '#5c3a1e'], HAIR = ['#1d1410', '#3b2417', '#6b4423', '#c9a25a', '#8a8a8a', '#a8431f'];

class PitchView {
  constructor(canvas, match, clubs) { this.c = canvas; this.g = canvas.getContext('2d'); this.setMatch(match, clubs); this.trail = []; this.fx = []; this.net = null; this.size(); }
  setMatch(m, clubs) { this.m = m; this.kit = kits(clubs[0], clubs[1]); this.seg = null; this.t = 0; this.hp = m.half % 2; this.spin = 0; this.fx = []; this.net = null; this.pos = new Map(); this.b = { x: 52.5, y: 34, h: 0 }; this.trail = []; }
  size() {
    const r = this.c.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2), w = Math.max(200, r.width), h = Math.max(150, r.height); if (this.w === w && this.h === h) return;
    this.w = w; this.h = h; this.d = d; this.c.width = w * d; this.c.height = h * d; this.port = h > w * 1.05;
    const pw = this.port ? W : L, ph = this.port ? L : W, mg = 5.5; this.k = Math.min(w / (pw + mg * 2), h / (ph + mg * 2)); this.ox = (w - pw * this.k) / 2; this.oy = (h - ph * this.k) / 2; this.bg = null;
  }
  /* Feldkoordinaten -> Bildschirm; Seitenwechsel zur Halbzeit */
  xy(x, y) { if (this.m.half % 2 === 0 && !this.noflip) { x = L - x; y = W - y; } return this.port ? [this.ox + y * this.k, this.oy + (L - x) * this.k] : [this.ox + x * this.k, this.oy + y * this.k]; }
  background() {
    const cv = document.createElement('canvas'); cv.width = this.c.width; cv.height = this.c.height; const g = cv.getContext('2d'), k = this.k; g.scale(this.d, this.d);
    // Ränge ringsum mit Zuschauern
    g.fillStyle = '#20302a'; g.fillRect(0, 0, this.w, this.h); const cols = [this.kit[0].b, this.kit[0].b, this.kit[0].s, '#d9d2c5', '#8b8f8c', '#3c4a44', this.kit[1].b]; let seed = 7; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const st = Math.max(5, k * 1.05); for (let y = st / 2; y < this.h; y += st) for (let x = st / 2; x < this.w; x += st) { if (R() < .16) continue; g.fillStyle = cols[Math.floor(R() * cols.length)]; g.globalAlpha = .5 + R() * .4; g.beginPath(); g.arc(x + R() * 2, y + R() * 2, st * .3, 0, 7); g.fill(); } g.globalAlpha = 1;
    const T = (x, y) => this.port ? [this.ox + y * k, this.oy + (L - x) * k] : [this.ox + x * k, this.oy + y * k];
    const box = (x0, y0, x1, y1, f) => { const [a, b] = T(x0, y0), [c, d] = T(x1, y1); g[f](Math.min(a, c), Math.min(b, d), Math.abs(c - a), Math.abs(d - b)); };
    g.fillStyle = 'rgba(0,0,0,.35)'; box(-4.6, -4.6, L + 4.6, W + 4.6, 'fillRect'); g.fillStyle = '#ff7a1a'; box(-4.2, -4.2, L + 4.2, W + 4.2, 'fillRect'); g.fillStyle = '#2a7d43'; box(-3.6, -3.6, L + 3.6, W + 3.6, 'fillRect');
    const G1 = '#2f8a4b', G2 = '#287a41', px = [-3.6, L + 3.6], py = [-3.6, W + 3.6];                                  // Rasenmuster
    if (LOOK.rasen === 1) for (let i = 0; i < 14; i++) for (let j = 0; j < 10; j++) { g.fillStyle = (i + j) % 2 ? G1 : G2; box(i ? i * 7.5 : px[0], j ? j * 6.8 : py[0], i === 13 ? px[1] : (i + 1) * 7.5, j === 9 ? py[1] : (j + 1) * 6.8, 'fillRect'); }
    else if (LOOK.rasen > 1) {
      g.save(); g.beginPath(); const [ax, ay] = T(px[0], py[0]), [bx, by] = T(px[1], py[1]); g.rect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)); g.clip(); const [mx, my] = T(L / 2, W / 2);
      if (LOOK.rasen === 2) { g.translate(mx, my); g.rotate(Math.PI / 4); for (let i = -12; i < 12; i++) { g.fillStyle = i % 2 ? G1 : G2; g.fillRect(i * 7.5 * k, -75 * k, 7.6 * k, 150 * k); } }
      else for (let i = 13; i > 0; i--) { g.fillStyle = i % 2 ? G1 : G2; g.beginPath(); g.arc(mx, my, i * 5.4 * k, 0, 7); g.fill(); }
      g.restore();
    } else for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? G1 : G2; box(i ? i * 7.5 : px[0], -3.6, i === 13 ? px[1] : (i + 1) * 7.5, W + 3.6, 'fillRect'); }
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
  play(seg) { this.seg = seg; this.t = 0; this.onPlay?.(seg); }
  /* Torjubel: je nach Freischaltung Konfetti, Bengalos oder Feuerwerk in den Farben des Teams */
  cheer(i) {
    if (REDUCED || !LOOK.jubel || this.fx.length) return; const c = [this.kit[i].b, this.kit[i].s, '#ff7a1a', '#ffffff'], add = o => this.fx.push(o), w = this.w, h = this.h;
    if (LOOK.jubel === 1) for (let n = 0; n < 110; n++) add({ k: 0, x: rnd(w), y: rnd(-h * .5, 0), vx: rnd(-20, 20), vy: rnd(h * .28, h * .55), a: rnd(6), l: 2.8, c: pick(c), s: rnd(4, 8) });
    else if (LOOK.jubel === 2) for (let n = 0; n < 90; n++) { const e = n % 6, x = w * (.08 + e * .168); add({ k: 1, x: x + rnd(-4, 4), y: e % 2 ? h - 6 : 6, vx: rnd(-14, 14), vy: (e % 2 ? -1 : 1) * rnd(8, 46), d: rnd(1.6), l: rnd(1.2, 2), c: c[e % 3 === 1 ? 2 : 0], s: rnd(7, 16) }); }
    else for (let b = 0; b < 5; b++) { const x = rnd(w * .15, w * .85), y = rnd(h * .15, h * .6), d = b * .38, q = c[b % 3 === 1 ? 2 : b % 3 ? 3 : 0]; for (let n = 0; n < 26; n++) { const a = n / 26 * 6.283, v = rnd(.7, 1) * Math.min(w, h) * .32; add({ k: 2, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, d, l: 1.15, c: q, s: 3 }); } }
  }
  effects(g, real) {
    const N = this.net; if (N) { N.t += real; const u = N.t / .7; if (u >= 1) this.net = null; else { const [x, y] = this.xy(...N.p); g.strokeStyle = `rgba(255,255,255,${.75 * (1 - u)})`; g.lineWidth = 2; for (const q of [1, 2.1, 3.2]) { g.beginPath(); g.arc(x, y, this.k * q * (.5 + u), 0, 7); g.stroke(); } } }
    if (!this.fx.length) return; const keep = [];
    for (const p of this.fx) {
      if (p.d > 0) { p.d -= real; keep.push(p); continue; } p.l -= real; if (p.l <= 0) continue; p.x += p.vx * real; p.y += p.vy * real; g.fillStyle = p.c; keep.push(p);
      if (p.k === 0) { p.a += real * 7; g.globalAlpha = Math.min(1, p.l); g.fillRect(p.x, p.y, p.s, p.s * (.25 + .75 * Math.abs(Math.sin(p.a)))); } else if (p.k === 1) { p.s += real * 14; g.globalAlpha = Math.min(.34, p.l * .3); g.beginPath(); g.arc(p.x, p.y, p.s, 0, 7); g.fill(); } else { p.vx *= 1 - 1.6 * real; p.vy = p.vy * (1 - 1.6 * real) + 26 * real; g.globalAlpha = Math.min(1, p.l * 1.4); g.beginPath(); g.arc(p.x, p.y, p.s * Math.min(1, p.l + .3), 0, 7); g.fill(); }
    }
    g.globalAlpha = 1; this.fx = keep;
  }
  /* dt in Ansichtssekunden, real in echten Sekunden */
  frame(dt, real) {
    this.size(); if (!this.bg) this.background(); const s = this.seg;
    if (this.m.half % 2 !== this.hp) { this.hp = this.m.half % 2; for (const v of this.pos.values()) { v.x = L - v.x; v.y = W - v.y; v.a += Math.PI; } this.b.x = L - this.b.x; this.b.y = W - this.b.y; /* Seitenwechsel ohne Sprung */ }
    if (s) this.t = Math.min(s.dur, this.t + dt); const f = s ? this.t / s.dur : 1, e = 1 - Math.exp(-Math.max(dt * 9, real * 5));
    const g = this.g; g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.bg, 0, 0); g.scale(this.d, this.d); const z = clamp(this.k * 1.6, 8, 17), pl = [];
    for (const sd of this.m.s) for (const m of sd.on) {
      const tx = m.px + (m.x - m.px) * f, ty = m.py + (m.y - m.py) * f; let v = this.pos.get(m); if (!v) { v = { x: tx, y: ty, a: sd.i ? Math.PI : 0, r: 0 }; this.pos.set(m, v); }
      const ox = v.x, oy = v.y; v.x += (tx - v.x) * e; v.y += (ty - v.y) * e; const dx = v.x - ox, dy = v.y - oy, sp = Math.hypot(dx, dy); v.r += sp * 1.6; v.sp = sp / Math.max(dt, .001);
      const want = sp > .01 && v.sp > 1 ? Math.atan2(dy, dx) : Math.atan2(this.b.y - v.y, this.b.x - v.x); let da = want - v.a; while (da > Math.PI) da -= 6.2832; while (da < -Math.PI) da += 6.2832; v.a += da * Math.min(1, real * 9); pl.push([m, sd, v]);
    }
    // Ball
    const b = this.b, lx = b.x, ly = b.y; b.h = 0; if (s) {
      const q = s.ball, hv = this.m.h && this.pos.get(this.m.h); let x = q.x0 + (q.x1 - q.x0) * f, y = q.y0 + (q.y1 - q.y0) * f;
      if ((q.k === 'run' || q.k === 'tackle') && hv) { x = hv.x + Math.cos(hv.a) * .9; y = hv.y + Math.sin(hv.a) * .9; const n = Math.min(1, e * 1.5); b.x += (x - b.x) * n; b.y += (y - b.y) * n; } else { b.x = x; b.y = y; b.h = (q.arc || 0) * 4 * f * (1 - f); }
    }
    if (s && s.goal !== undefined && f >= 1 && !s.hit) { s.hit = 1; this.net = { t: 0, p: [b.x, b.y] }; } this.spin += Math.min(3, hyp(b.x - lx, b.y - ly)) * 1.1;
    const [bx, by] = this.xy(b.x, b.y); if (s && s.ball.k === 'shot') this.trail.push([bx, by - b.h * this.k * .5]); else this.trail.shift(); if (this.trail.length > 14) this.trail.shift();
    if (!s || s.ball.k !== 'shot') this.trail.length = Math.min(this.trail.length, 8);
    pl.sort((p, q) => this.xy(p[2].x, p[2].y)[1] - this.xy(q[2].x, q[2].y)[1]);
    for (const [m, sd, v] of pl) this.player(g, m, this.kit[sd.i], v, z, m === this.m.h, sd);
    if (this.trail.length > 1) { g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = z * .16; g.beginPath(); this.trail.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); }
    const r = z * .27 * (1 + b.h * .06); g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(bx + b.h * this.k * .25 + 1, by + b.h * this.k * .15 + 1.5, r, r * .75, 0, 0, 7); g.fill(); const Y = by - b.h * this.k * .5;
    const [c1, c2] = BALLS2D[LOOK.ball]; g.fillStyle = c1; g.strokeStyle = '#1a1a1a'; g.lineWidth = .8; g.beginPath(); g.arc(bx, Y, r, 0, 7); g.fill(); g.stroke();
    g.fillStyle = c2; for (let i = 0; i < 3; i++) { const w = this.spin + i * 2.094; g.beginPath(); g.arc(bx + Math.cos(w) * r * .55, Y + Math.sin(w) * r * .55, r * .27, 0, 7); g.fill(); }
    const h = this.m.h, hv = h && this.pos.get(h); if (hv && !this.plain) { const [x, y] = this.xy(hv.x, hv.y); g.font = `600 ${Math.max(12, z * 1.05)}px "Sofia Sans Extra Condensed",sans-serif`; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(8,30,18,.8)'; g.fillStyle = '#fff'; const n = h.p.ln, yy = y - z * 1.25 < 14 ? y + z * 2.1 : y - z * 1.25; g.strokeText(n, x, yy); g.fillText(n, x, yy); }
    this.effects(g, real);
  }
  player(g, m, kit, v, z, has, sd) {
    const [x, y] = this.xy(v.x, v.y); let a = v.a; if (this.m.half % 2 === 0 && !this.noflip) a += Math.PI; if (this.port) a -= Math.PI / 2; const st = Math.sin(v.r * 1.7) * Math.min(1, v.sp / 4) * z * .34, gk = m.pos === 'TW', body = gk ? kit.gk : kit.b, slv = gk ? '#1f2a24' : kit.s, lk = m.p.look;
    g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(x + z * .28, y + z * .34, z * .74, z * .5, .3, 0, 7); g.fill();
    if (has) { g.strokeStyle = '#ff7a1a'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, z * 1.02, 0, 7); g.stroke(); }
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = '#16181c'; g.beginPath(); g.ellipse(st, -z * .24, z * .3, z * .15, 0, 0, 7); g.ellipse(-st, z * .24, z * .3, z * .15, 0, 0, 7); g.fill(); // Schuhe
    g.fillStyle = SKIN[lk % 5]; g.beginPath(); g.arc(-st * .6 + z * .1, -z * .74, z * .17, 0, 7); g.arc(st * .6 + z * .1, z * .74, z * .17, 0, 7); g.fill(); // Hände
    g.fillStyle = slv; g.beginPath(); g.ellipse(0, 0, z * .36, z * .8, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = .8; g.stroke();
    g.fillStyle = body; g.beginPath(); g.ellipse(0, 0, z * .44, z * .62, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,.14)'; g.beginPath(); g.ellipse(-z * .14, 0, z * .22, z * .46, 0, 0, 7); g.fill();
    g.fillStyle = SKIN[lk % 5]; g.beginPath(); g.arc(z * .08, 0, z * .25, 0, 7); g.fill(); g.fillStyle = HAIR[(lk >> 3) % 6]; g.beginPath(); g.arc(.01, 0, z * .24, 1.1, 5.18); g.fill(); g.restore();
    if (m.yel || m.inj) { g.fillStyle = m.inj ? '#fff' : '#ffd60a'; g.fillRect(x + z * .6, y - z * 1, z * .32, z * .44); if (m.inj) { g.fillStyle = '#d3202e'; g.fillRect(x + z * .71, y - z * .95, z * .1, z * .34); g.fillRect(x + z * .64, y - z * .83, z * .24, z * .1); } }
    if (!this.plain && z > 6) { g.font = `700 ${Math.max(9.5, z * .8)}px "Sofia Sans Extra Condensed",sans-serif`; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.88)'; g.fillText(m.p.no, x, y + z * 1.62); }
  }
}

/* ---------- Texte zum Spiel ---------- */
const TXT = {
  goal: { box: ['Tor! {p} schiebt überlegt ein.', 'Tor! {p} trifft aus kurzer Distanz.', 'Tor! {p} lässt dem Torwart keine Chance.'], far: ['Traumtor! {p} zieht aus der Ferne ab und trifft.', 'Tor! {p} nimmt aus der zweiten Reihe Maß.'], head: ['Tor! {p} köpft wuchtig ein.', 'Tor! {p} steigt am höchsten und nickt ein.'], pen: ['Tor! {p} verwandelt den Elfmeter sicher.'], fk: ['Tor! {p} zirkelt den Freistoß ins Netz.'] },
  save: ['{q} hält den Schuss von {p}.', '{p} zieht ab, {q} ist zur Stelle.', '{q} pariert gegen {p}.'], miss: ['{p} schießt vorbei.', '{p} verzieht.', 'Der Abschluss von {p} geht drüber.'], post: ['Pfosten! {p} hat Pech.'], block: ['Schuss von {p} geblockt.'],
  pensave: ['{q} hält den Elfmeter von {p}!'], penmiss: ['{p} verschießt den Elfmeter!'], foul: ['Foul von {p} an {q}.'], yellow: ['Gelb für {p}.'], red: ['Rot für {p}!'], pen: ['Elfmeter! {p} wurde gefoult.'], corner: ['Ecke, {p} tritt an.'], offside: ['{p} steht im Abseits.'],
  et: ['Unentschieden nach 90 Minuten: Es gibt Verlängerung.'], et2: ['Seitenwechsel in der Verlängerung.'], so: ['Noch immer unentschieden. Elfmeterschießen!'], sogoal: ['{p} verwandelt.', '{p} trifft sicher.', '{p} schickt den Torwart in die falsche Ecke.'], sosave: ['{q} hält gegen {p}!'], somiss: ['{p} schießt daneben!', '{p} trifft nur die Latte!'],
  inj: ['{p} hat sich verletzt.'], sub: ['Wechsel: {p} kommt für {q}.'], ht: ['Halbzeit.'], ft: ['Schlusspfiff!'],
};
const BIG = { goal: 1, yellow: 1, red: 1, pen: 1, pensave: 1, penmiss: 1, inj: 1, sub: 1, ht: 1, ft: 1, post: 1, et: 1, so: 1, sogoal: 1, sosave: 1, somiss: 1 };
function eventText(e) { let t = TXT[e.t]; if (!t) return ''; if (e.t === 'goal') t = t[e.how]; if (e.t === 'red' && e.second) return `Gelb-Rot für ${pname(e.p.p)}!`; const i = (e.mn + (e.p ? e.p.id : 0)) % t.length; let s = t[i].replace('{p}', () => pname(e.p.p)).replace('{q}', () => e.q ? pname(e.q.p) : ''); if (e.t === 'goal' && e.q) s += ` Vorlage: ${sname(e.q.p)}.`; return s; }

/* ---------- Ton ----------
   Alles entsteht im Browser. Das Rauschen wird einmal berechnet und dann nur noch abgespielt, damit im Spiel nichts stockt. */
const Snd = {
  on: true, vol: .8, ac: null, out: null, noise: null, amb: null,
  init() {
    try {
      if (!this.ac) {
        const c = this.ac = new (window.AudioContext || window.webkitAudioContext)(), n = c.sampleRate * 3, b = this.noise = c.createBuffer(1, n, c.sampleRate), a = b.getChannelData(0); let y = 0;
        for (let i = 0; i < n; i++) { y = y * .93 + (Math.random() * 2 - 1) * .07; a[i] = y * 6; } for (let i = 0; i < 4000; i++) { const u = i / 4000; a[i] = a[i] * u + a[n - 4000 + i] * (1 - u); }
        this.out = c.createGain(); this.out.gain.value = this.vol; this.out.connect(c.createDynamicsCompressor()).connect(c.destination);
      }
      this.ac.resume().catch(() => {});
    } catch (e) { this.ac = null; }
  },
  ok() { return this.on && this.ac; },
  volume(v) { this.vol = v; if (this.out) this.out.gain.value = v; },
  sleep(yes) { if (this.ac) (yes ? this.ac.suspend() : this.ac.resume()).catch(() => {}); },
  hiss(v, d, f, q = .6, up = .2) { // gefiltertes Rauschen
    const c = this.ac, t = c.currentTime, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + up); g.gain.linearRampToValueAtTime(0, t + d); s.connect(b).connect(g).connect(this.out); s.start(t, Math.random() * 2); s.stop(t + d + .05); return b;
  },
  tone(f, t, d, v, type = 'sine', to = f) { const c = this.ac, o = c.createOscillator(), g = c.createGain(); t += c.currentTime; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(this.out); o.start(t); o.stop(t + d + .02); },
  whistle(n = 1) { if (!this.ok()) return; const c = this.ac; for (let i = 0; i < n; i++) { const t = c.currentTime + i * .32, o = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(), g = c.createGain(); o.type = 'square'; o.frequency.value = 2350; l.frequency.value = 38; lg.gain.value = 140; l.connect(lg).connect(o.frequency); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.035, t + .02); g.gain.setValueAtTime(.035, t + (i === n - 1 ? .34 : .16)); g.gain.linearRampToValueAtTime(0, t + (i === n - 1 ? .42 : .22)); o.connect(g).connect(this.out); o.start(t); l.start(t); o.stop(t + .5); l.stop(t + .5); } },
  crowd(v = .16, d = 2.6) { if (this.ok()) this.hiss(v, d, 900, .6, .25); },
  roar(own) { if (!this.ok()) return; this.hiss(own ? .42 : .15, own ? 4 : 2.4, 1000, .5, .3); if (own) this.hiss(.2, 3.2, 1900, .8, .5); },
  gasp() { if (!this.ok()) return; const b = this.hiss(.16, 1.1, 1100, 1.1, .12), t = this.ac.currentTime; b.frequency.setValueAtTime(1200, t); b.frequency.linearRampToValueAtTime(480, t + 1); },
  kick(p = .5) { if (!this.ok()) return; this.tone(150 + p * 60, 0, .09, .1 + p * .16, 'sine', 55); },
  clang() { if (!this.ok()) return; this.tone(1180, 0, .5, .09, 'triangle'); this.tone(1790, 0, .35, .05); },
  fanfare() { if (!this.ok()) return; [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i * .11, i === 3 ? .7 : .2, .09, 'triangle')); },
  /* Stadionatmosphäre: level 0 bis 1 */
  ambient(level) {
    if (!this.ac) return; const c = this.ac, t = c.currentTime; if (!this.amb) { if (!level || !this.on) return; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = 'lowpass'; f.frequency.value = 650; g.gain.value = 0; s.connect(f).connect(g).connect(this.out); s.start(); this.amb = { s, g }; }
    const a = this.amb; a.g.gain.cancelScheduledValues(t); a.g.gain.setTargetAtTime(this.on ? level * .11 : 0, t, .6); if (!level) { this.amb = null; a.s.stop(t + 3); }
  },
};
