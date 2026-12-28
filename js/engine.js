'use strict';
/* Spiel-Engine. Dieselbe Rechnung läuft für die animierte Ansicht und für alle Spiele im Hintergrund.
   Jeder Schritt ist eine Aktion (Pass, Dribbling, Flanke, Schuss ...). Ob sie gelingt, folgt aus
   Attributen, Kondition, Laune, Position auf dem Feld und den Taktikreglern beider Teams.
   Koordinaten: Feld 105 x 68 Meter, Heim greift nach +x an. */

const hyp = (a, b) => Math.sqrt(a * a + b * b);
const L = 105, W = 68, CLOCK = 11.5;         // 1 Ansichtssekunde = 11,5 Spielsekunden
const HALF = [0, 45, 90, 105, 120];             // letzte Minute jedes Abschnitts; Abschnitt 5 und 6 sind das Elfmeterschießen
const PUSH = { TW: 0, IV: 3, LV: 11, RV: 11, DM: 5, ZM: 8, OM: 7, LA: 7, RA: 7, ST: 5 };
const CAP = { TW: 14, IV: 50, LV: 84, RV: 84, DM: 70, ZM: 86, OM: 95, LA: 98, RA: 98, ST: 99 };

const MIDF = { ZM: 1, OM: 1, DM: 1, LA: 1, RA: 1 };
const slotScore = (p, pos) => strAt(p, pos) * (.72 + .28 * p.fit / 100) * (.94 + .12 * p.mor / 100);
const available = p => !p.inj && !p.sus;

/* Beste Elf für eine Formation: gierig besetzen, dann durch Tausch verbessern */
function bestXI(players, form, score = slotScore) {
  const slots = FORMATIONS[form], pool = players.slice(), xi = new Array(11).fill(null);
  const order = [0, 9, 10, 8, 7, 5, 6, 1, 4, 2, 3];
  for (const i of order) {
    let b = -1, bs = -1;
    pool.forEach((p, j) => { const s = score(p, slots[i][0]); if (s > bs) { bs = s; b = j; } });
    if (b >= 0) xi[i] = pool.splice(b, 1)[0];
  }
  for (let r = 0; r < 3; r++) {
    for (let i = 0; i < 11; i++) for (let j = i + 1; j < 11; j++) {
      if (!xi[i] || !xi[j]) continue;
      const a = slots[i][0], c = slots[j][0];
      if (score(xi[i], a) + score(xi[j], c) < score(xi[j], a) + score(xi[i], c) - 1e-9) [xi[i], xi[j]] = [xi[j], xi[i]];
    }
    for (let i = 0; i < 11; i++) for (let j = 0; j < pool.length; j++)
      if (xi[i] && score(pool[j], slots[i][0]) > score(xi[i], slots[i][0]) + 1e-9) [xi[i], pool[j]] = [pool[j], xi[i]];
  }
  return xi;
}
function bestBench(players, xi, n = 9) {
  const rest = players.filter(p => !xi.includes(p)).sort((a, b) => slotScore(b, b.pos) - slotScore(a, a.pos));
  const gk = rest.find(p => p.pos === 'TW');
  const out = rest.filter(p => p !== gk).slice(0, gk ? n - 1 : n);
  return gk ? [gk, ...out] : out;
}

/* t: {id, form, tac, xi:[Spieler|null], bench:[Spieler], human, auto, mom}. ko: Bei Gleichstand gibt es Verlängerung und Elfmeterschießen. */
class Match {
  constructor(home, away, ko) {
    this.ko = !!ko; this.askN = 0;
    this.s = [home, away].map((t, i) => this.makeSide(t, i));
    this.clock = 0; this.half = 1; this.over = false; this.poss = 0; this.goals = [];
    this.add = [rint(40, 150), rint(110, 300), rint(10, 70), rint(20, 110)];
    this.first = Math.random() < .5 ? 0 : 1; this.last = null; this.st = 'kick'; this.poss = this.first;
    this.ball = { x: L / 2, y: W / 2 }; this.h = null; this.tickN = 0; this.log = [];
    this.pens = null; this.so = '';            // Elfmeterschießen: Treffer je Seite und Zwischenstand als Text
    for (const s of this.s) for (const m of s.on) { const [x, y] = this.abs(s, this.kickX(m), m.sy); m.x = m.px = x; m.y = m.py = y; }
    this.refresh();
  }
  makeSide(t, i) {
    const side = { id: t.id, i, form: t.form, tac: { ...t.tac }, human: !!t.human, auto: t.auto !== false, g: 0, subs: 5, on: [], bench: [], off: [],
      st: { sh: 0, sot: 0, xg: 0, pos: 0, pa: 0, pok: 0, co: 0, fo: 0, of: 0, ye: 0, re: 0, tk: 0 }, pendingInj: null, managed: 0, mo: 1, mom: !!t.mom, ask: null, asks: 0, askAt: 0, did: [], talked: '', taker: null, slow: 0 };
    const slots = FORMATIONS[t.form];
    t.xi.forEach((p, k) => { if (p) side.on.push(this.mp(p, slots[k], k, 0)); });
    side.bench = t.bench.map(p => this.mp(p, slots[0], -1, null));
    return side;
  }
  mp(p, slot, k, from) {
    return { p, id: p.id, k, pos: slot[0], sx: slot[1], sy: slot[2], e: [0, 0, 0, 0, 0, 0, 0], fit: p.fit, x: 0, y: 0, px: 0, py: 0, run: 0, down: 0,
      yel: 0, red: 0, g: 0, a: 0, sh: 0, pa: 0, pok: 0, tk: 0, lost: 0, sv: 0, fo: 0, inj: null, from, to: null };
  }
  kickX(m) { return m.pos === 'TW' ? 4 : Math.min(m.sx * .68 + 3, 50); }
  /* relative <-> absolute Koordinaten */
  abs(s, x, y) { return s.i ? [L - x, W - y] : [x, y]; }
  rx(s, x) { return s.i ? L - x : x; }
  ry(s, y) { return s.i ? W - y : y; }
  refresh() {
    for (const s of this.s) s.nst = s.on.filter(m => m.pos === 'ST').length;
    for (const s of this.s) for (const m of s.on) {
      const f = fam(m.p.pos, m.pos) * (.72 + .28 * m.fit / 100) * (.94 + .12 * m.p.mor / 100) * (s.i ? .988 : 1.016) * (m.inj ? .7 : 1) * s.mo;
      // Zur Mitte gestaucht, damit auch der Außenseiter Chancen hat
      for (let i = 0; i < 7; i++) m.e[i] = 60 + (m.p.a[i] * f * 1.06 - 60) * .56;
      if (m.pos === 'TW' && m.p.pos !== 'TW') m.e[GKP] = Math.min(m.e[GKP], 12); if (m.calm) m.e[DEF] -= 5;
    }
  }
  minute() { return Math.min(HALF[Math.min(this.half, 4)], Math.floor(this.clock / 60) + 1); }
  minuteText() {
    const end = HALF[Math.min(this.half, 4)], m = Math.floor(this.clock / 60); if (this.half > 4) return '120';
    return m >= end ? `${end}+${m - end + 1}` : String(m + 1);
  }
  gk(s) { return s.on.find(m => m.pos === 'TW') || s.on[0]; }
  event(t, s, m, q, x) { const e = { t, min: this.minuteText(), mn: this.minute(), s: s ? s.i : -1, p: m || null, q: q || null, ...x, sc: [this.s[0].g, this.s[1].g] }; this.ev.push(e); this.log.push(e); return e; }

  /* Ereignis außerhalb eines Schritts, zum Beispiel nach einer Entscheidung am Spielfeldrand */
  note(t, s, m, q) { const e = this.ev; this.ev = e || []; this.event(t, s, m, q); }

  /* ---------- Laufwege ---------- */
  move(dur, opt = {}) {
    const b = this.ball;
    for (const s of [this.s[1 - this.poss], this.s[this.poss]]) { // Abwehr zuerst: so gilt für Heim und Gast dasselbe
      const o = this.s[1 - s.i], t = s.tac, inP = s.i === this.poss, bx = this.rx(s, b.x), by = this.ry(s, b.y);
      let off = 0, press = null;
      if (inP) {
        let a1 = 0, a2 = 0; for (const m of o.on) { const x = this.rx(s, m.x); if (x > a1) { a2 = a1; a1 = x; } else if (x > a2) a2 = x; } off = Math.max(a2 || 52, bx, 52.5);
      } else {
        const n = bx > 62 ? (t.press > 66 ? 2 : t.press > 34 ? 1 : 0) : 1 + (t.press > 58 ? 1 : 0);
        let p1 = null, p2 = null, d1 = 1e9, d2 = 1e9;
        for (const m of s.on) { if (m.pos === 'TW' || m.down) continue; const d = hyp(m.x - b.x, m.y - b.y); if (d < d1) { d2 = d1; p2 = p1; d1 = d; p1 = m; } else if (d < d2) { d2 = d; p2 = m; } }
        press = [n > 0 ? p1 : null, n > 1 ? p2 : null];
      }
      const wide = .74 + .5 * t.wid / 100;
      for (const m of s.on) {
        let tx, ty, v = 6.2 + m.e[TMP] * .06;
        if (m === this.h && inP && !opt.free) { m.run = 0; continue; }
        if (opt.kick) { tx = this.kickX(m); ty = m.sy; v = 40; }
        else if (opt.corner !== undefined) {
          const att = s.i === opt.corner; v = 22;
          if (m.pos === 'TW') { tx = att ? 14 : 2; ty = 34; }
          else if (att) { const stay = m.pos === 'IV' ? s.on.filter(q => q.pos === 'IV').indexOf(m) > 0 : m.pos === 'LV' || m.pos === 'DM'; tx = stay ? 58 : 92 + (m.k * 37 % 10); ty = stay ? m.sy : 24 + (m.k * 53 % 21); }
          else { tx = m.pos === 'ST' ? 34 : 5 + (m.k * 31 % 10); ty = 25 + (m.k * 47 % 19); }
        }
        else if (opt.pen !== undefined) {
          v = 22; const att = s.i === opt.pen;
          if (m.pos === 'TW') { tx = att ? 10 : .6; ty = 34; } else { tx = att ? 82 - (m.k % 3) * 2 : 23 + (m.k % 3) * 2; ty = 14 + m.k * 4; }
        }
        else if (opt.so !== undefined) { // Elfmeterschießen: Schütze und Torwart am Tor, alle anderen am Mittelkreis
          const att = s.i === opt.so; v = 26;
          if (m.pos === 'TW') { tx = att ? 86 : .6; ty = att ? 8 : 34; } else { tx = att ? (s.i ? 55 : 49) : (s.i ? 50 : 56); ty = 20 + m.k * 2.7; if (!att) ty = W - ty; }
        }
        else if (opt.party !== undefined && s.i === opt.party && m.pos !== 'TW') { tx = this.rx(s, opt.at.x) + Math.cos(m.k) * 2.5; ty = this.ry(s, opt.at.y) + Math.sin(m.k * 2) * 2.5; v = 11; }
        else if (m.pos === 'TW') { tx = 3.5 + clamp((bx - 45) * .16, 0, 10); ty = 34 + clamp((by - 34) * .16, -4, 4); }
        else if (inP) {
          tx = m.sx + (bx - 46) * .62 + (t.ment - 50) / 50 * PUSH[m.pos] * (t.ment < 50 ? .7 : 1);
          tx = clamp(tx, 10, CAP[m.pos] + (t.ment - 50) * .06);
          ty = 34 + (m.sy - 34) * wide + (by - 34) * .2;
          if (bx > 76 && (m.pos === 'ST' || m.pos === 'OM' || m.pos === 'LA' || m.pos === 'RA') && Math.abs(by - ty) > 12) { tx = m.pos === 'OM' ? 88 : 95; ty = 34 + (m.sy - 34) * .42; }
          m.run = 0; // nachrückende Mittelfeldspieler
          if (bx > 66 && (m.pos === 'ZM' || m.pos === 'OM' || m.pos === 'LA' || m.pos === 'RA') && ((this.tickN >> 3) * 7 + m.k * 3) % 5 < (t.ment > 60 ? 3 : t.ment < 30 ? 1 : 2)) { tx = 90; ty = 34 + (m.sy - 34) * .4; }
          if (m.pos !== 'IV' && m.pos !== 'DM' && tx > off - 14 && Math.random() < .16 + t.tempo * .0012 + t.ment * .0008) m.run = 1;
          if (tx > off - .4) tx = off - .4;
          ty += Math.sin(this.tickN * .7 + m.k * 2) * 2; tx += Math.cos(this.tickN * .5 + m.k) * 1.2;
        } else {
          tx = 14.5 + t.line * .15 + (m.sx - 21) * .6 + (bx - 40) * .5 + (t.ment - 50) / 50 * PUSH[m.pos] * (t.ment < 50 ? .45 : 1.2);
          const lim = m.sx < 30 ? 34 + t.line * .16 : 78; tx = clamp(tx, 6, lim);
          ty = 34 + (m.sy - 34) * (.6 + t.wid * .0014) + (by - 34) * .42;
          if (m === press[0] || m === press[1]) { const g = hyp(bx, by - 34) || 1; tx = bx - bx / g * .9; ty = by - (by - 34) / g * .9; v *= 1.02 + t.press * .0015; }
          else {
            let bd = 12, bm = null;
            for (const q of o.on) { if (q === this.h) continue; const qx = this.rx(s, q.x), qy = this.ry(s, q.y), d = hyp(qx - tx, qy - ty); if (d < bd && qx < tx + 9) { bd = d; bm = q; } }
            if (bm) { const k = (bx < 38 ? .72 : .45) + (50 - t.ment) * .004 + (50 - t.press) * .0012; tx += (this.rx(s, bm.x) - 1.6 - tx) * k; ty += (this.ry(s, bm.y) - ty) * k; }
            tx = Math.max(tx, 3);
          }
        }
        if (m.down) { m.down--; v *= .15; }
        const [ax, ay] = this.abs(s, tx, clamp(ty, 1, W - 1)), dx = ax - m.x, dy = ay - m.y, d = hyp(dx, dy), mx = v * dur, k = d > mx ? mx / d : 1;
        m.x = clamp(m.x + dx * k, .3, L - .3); m.y = clamp(m.y + dy * k, .3, W - .3);
        m.fit = Math.max(20, m.fit - Math.min(d, mx) * .0132 * (1.45 - m.p.a[PHY] * .0075) * (.68 + t.press * t.press * .000055 + t.tempo * .0032) * (m.pos === 'TW' ? .5 : 1));
      }
    }
  }
  seg(dur, ball, opt) {
    this.move(dur, opt); this.tickN++; if (this.half < 5) { this.clock += dur * CLOCK * (this.s[this.poss].slow ? 1.3 : 1); this.s[this.poss].st.pos += dur; }
    if (this.tickN % 12 === 0) this.refresh();
    return { dur, ball: { ...ball, x1: ball.x1 ?? this.ball.x, y1: ball.y1 ?? this.ball.y }, ev: this.ev, h: this.h };
  }
  give(m, s, x, y) { this.poss = s.i; this.h = m; if (x !== undefined) { m.x = clamp(x, .5, L - .5); m.y = clamp(y, .5, W - .5); } this.ball = { x: m.x, y: m.y }; }

  /* Seitenwechsel: Die Ansicht dreht sich mit jedem Abschnitt, deshalb spiegeln sich alle Standorte. */
  flip(half) { if (half % 2 !== this.half % 2) { for (const s of this.s) for (const m of s.on) { m.x = m.px = L - m.x; m.y = m.py = W - m.y; } this.ball = { x: L - this.ball.x, y: W - this.ball.y }; } this.half = half; }
  nextHalf(t, half, clock) {
    this.event(t); this.flip(half); this.clock = clock; this.poss = half % 2 ? this.first : 1 - this.first; this.st = 'kick'; this.h = null; const from = { x0: this.ball.x, y0: this.ball.y }; this.ball = { x: L / 2, y: W / 2 };
    for (const s of this.s) { s.ask = null; if (t === 'et') s.subs++; for (const m of s.on) m.fit = Math.min(100, m.fit + (t === 'et2' ? 1 : 4)); }
    this.refresh(); const sg = this.seg(1.2, { ...from, k: 'dead' }, { kick: 1, free: 1 }); this.clock = clock; return sg;
  }
  end(from) {
    this.over = true; this.event('ft'); for (const s of this.s) { s.ask = null; for (const m of s.on) m.to = Math.min(90, this.minute()); }
    return { dur: .6, ball: { ...from, x1: from.x0, y1: from.y0, k: 'dead' }, ev: this.ev, h: null };
  }

  /* ---------- Elfmeterschießen ---------- */
  shootout(from) {
    this.event('so'); this.pens = [[], []]; this.so = '0:0'; this.st = 'so'; this.h = null; this.soFirst = Math.random() < .5 ? 0 : 1; for (const s of this.s) s.ask = null;
    this.soList = this.s.map(s => s.on.slice().sort((a, b) => (a.pos === 'TW') - (b.pos === 'TW') || b.e[SHO] * .7 + b.e[TEC] * .3 - a.e[SHO] * .7 - a.e[TEC] * .3)); this.poss = this.soFirst; this.flip(this.poss ? 6 : 5);
    from = { x0: this.ball.x, y0: this.ball.y }; this.ball = { x: this.poss ? 11 : L - 11, y: 34 }; return this.seg(1.6, { ...from, k: 'dead' }, { so: this.poss, free: 1 });
  }
  soStep() {
    const [a, b] = this.pens, n = a.length + b.length, i = n % 2 ? 1 - this.soFirst : this.soFirst, S = this.s[i];
    if (this.st === 'so') {
      this.poss = i; this.flip(i ? 6 : 5); const l = this.soList[i], t = l[this.pens[i].length % l.length], from = { x0: this.ball.x, y0: this.ball.y }; for (const m of S.on) { m.px = m.x; m.py = m.y; }
      this.ball = { x: i ? 11 : L - 11, y: 34 }; this.h = t; const sg = this.seg(1.9, { ...from, k: 'dead' }, { so: i, free: 1 }); this.give(t, S, i ? 12.2 : L - 12.2, 34); this.ball = { x: i ? 11 : L - 11, y: 34 }; this.st = 'sok'; return sg;
    }
    const h = this.h, g = this.gk(this.s[1 - i]), sk = h.e[SHO] * .7 + h.e[TEC] * .3, ok = Math.random() < clamp(.76 * Math.exp((sk - g.e[GKP]) / 150) + (h.p.mor - 60) * .0012, .5, .92), held = !ok && Math.random() < .62;
    this.pens[i].push(ok ? 1 : 0); this.so = this.pens.map(p => sum(p)).join(':'); if (held) g.sv++; const from = { x0: this.ball.x, y0: this.ball.y }, by = 34 + rnd(-3.2, 3.2);
    const e = this.event(ok ? 'sogoal' : held ? 'sosave' : 'somiss', S, h, held ? g : null, { how: this.so }); this.ball = { x: i ? (ok ? -1.3 : held ? .8 : -1.6) : L + (ok ? 1.3 : held ? -.8 : 1.6), y: ok || held ? by : by < 34 ? 27 : 41 };
    this.st = 'so'; const [x, y] = this.pens.map(p => sum(p)), [nx, ny] = this.pens.map(p => p.length), done = Math.max(nx, ny) <= 5 && nx + ny <= 10 ? x > y + 5 - ny || y > x + 5 - nx : nx === ny && x !== y; if (done || (nx === 5 && ny === 5 && x !== y)) this.st = 'soend';
    return this.seg(.75, { ...from, k: 'shot', arc: 1 }, { so: i, free: 1 });
  }

  /* ---------- Ein Schritt ---------- */
  step() {
    if (this.over) return null;
    this.ev = [];
    for (const s of this.s) for (const m of s.on) { m.px = m.x; m.py = m.y; }
    const from = { x0: this.ball.x, y0: this.ball.y };
    const calm = this.st === 'open' || this.st === 'kick';
    if (this.st === 'soend') return this.end(from);
    if (this.half > 4) return this.soStep();
    if (calm && this.clock >= HALF[this.half] * 60 + this.add[this.half - 1]) {
      const level = this.ko && this.s[0].g === this.s[1].g;
      if (this.half === 1) return this.nextHalf('ht', 2, 2700);
      if (this.half === 3) return this.nextHalf('et2', 4, 6300);
      if (!level) return this.end(from);
      return this.half === 2 ? this.nextHalf('et', 3, 5400) : this.shootout(from);
    }
    for (const s of this.s) if (s.ask && this.minute() > s.ask.mn + 9) s.ask = null; else if (s.human && s.mom) findMoment(this, s);
    for (const s of this.s) if (!s.human || s.auto) this.manage(s);
    const S = this.s[this.poss], O = this.s[1 - this.poss];
    switch (this.st) {
      case 'kick': {
        this.ball = { x: L / 2, y: W / 2 }; this.h = null;
        const sg = this.seg(1.5, { ...from, k: 'dead' }, { kick: 1, free: 1 });
        const m = S.on.filter(q => q.pos !== 'TW').sort((a, b) => b.sx - a.sx)[0] || S.on[0]; this.give(m, S, L / 2, W / 2); this.st = 'open'; return sg;
      }
      case 'corner': {
        S.st.co++; const top = this.ball.y < W / 2; const cx = S.i ? .5 : L - .5, cy = top ? .5 : W - .5;
        const t = S.on.filter(m => m.pos !== 'TW' && m.pos !== 'IV').sort((a, b) => b.e[PAS] - a.e[PAS])[0] || S.on[0];
        this.event('corner', S, t); this.ball = { x: cx, y: cy }; this.h = t;
        const sg = this.seg(1.5, { ...from, k: 'dead' }, { corner: S.i, free: 1 }); this.give(t, S, cx, cy); this.st = 'cornerkick'; return sg;
      }
      case 'cornerkick': return this.cross(from, true);
      case 'pen0': {
        const t = S.taker && S.on.includes(S.taker) ? S.taker : S.on.filter(m => m.pos !== 'TW').sort((a, b) => b.e[SHO] - a.e[SHO])[0] || S.on[0]; S.taker = S.ask = null;
        this.ball = { x: S.i ? 11 : L - 11, y: 34 }; this.h = t;
        const sg = this.seg(1.8, { ...from, k: 'dead' }, { pen: S.i, free: 1 }); this.give(t, S, S.i ? 12.2 : L - 12.2, 34); this.ball = { x: S.i ? 11 : L - 11, y: 34 }; this.st = 'pen'; return sg;
      }
      case 'pen': return this.shoot(from, { pen: 1 });
      case 'head': return this.shoot(from, { head: 1 });
      case 'fk': {   // direkter Freistoß
        this.st = 'open'; const t = S.on.filter(m => m.pos !== 'TW').sort((a, b) => b.e[SHO] + b.e[TEC] - a.e[SHO] - a.e[TEC])[0];
        this.give(t, S, this.ball.x, this.ball.y); return this.shoot(from, { fk: 1 });
      }
      case 'gkick': {
        const g = this.gk(S); this.give(g, S, S.i ? L - 5 : 5, 34); this.st = 'open'; return this.seg(1, { ...from, k: 'dead' });
      }
    }
    return this.open(from, S, O);
  }

  /* ---------- Freies Spiel ---------- */
  val(x, y) { const d = hyp(L - x, y - 34); return .005 + .15 * Math.exp(-d / 14); }
  open(from, S, O) {
    const h = this.h, hx = this.rx(S, h.x), hy = this.ry(S, h.y), t = S.tac;
    // Druck durch Gegner
    let pr = 0, nd = 99, near = null;
    for (const m of O.on) { const d = hyp(m.x - h.x, m.y - h.y); if (m.pos !== 'TW' || hx > 95) pr += Math.exp(-(d * d) / 11); if (d < nd && m.pos !== 'TW' && !m.down) { nd = d; near = m; } }
    pr = Math.min(pr, 1.7) * (.90 + O.tac.press * .002); if (this.freeBall) { pr = 0; nd = 99; } this.freeBall = false;
    // Zweikampf
    if (near && nd < 3.3 && h.pos !== 'TW' && Math.random() < .185 + O.tac.press * .0008 + O.tac.hard * .0008) {
      const D = near.e[DEF] * .62 + near.e[PHY] * .22 + near.e[TMP] * .16, A = h.e[TEC] * .55 + h.e[PHY] * .22 + h.e[TMP] * .23;
      if (Math.random() < sig((D - A) / 13 - .2 + (O.tac.hard - 40) * .0028)) {
        near.tk++; O.st.tk++; h.lost++; this.give(near, O); this.injury(h, .0016, O.tac.hard);
        return this.seg(.55, { ...from, k: 'tackle' });
      }
      if (Math.random() < .2 + O.tac.hard * .0052) return this.foul(from, S, O, h, near, hx, hy);
      near.down = O.tac.press > 60 ? 2 : 1; pr *= .35;
    }
    // Optionen sammeln
    const opts = [], risk = 1.35 - t.ment * .008, vis = h.e[PAS] * .7 + h.e[TEC] * .3;
    const lossV = (x, y) => this.val(L - x, y) * (.55 + Math.max(0, 50 - t.ment) * .012) * risk;
    for (const m of S.on) {
      if (m === h) continue;
      let mx = this.rx(S, m.x), my = this.ry(S, m.y); const thru = m.run && mx > 48;
      if (m.pos === 'TW' && hx > 45) continue;
      if (thru) { mx = Math.min(mx + rnd(7, 12), 99); my += (34 - my) * .22; }
      const d = hyp(mx - hx, my - hy); if (d < 3 || d > 62) continue;
      const loft = d > 27, bt = d / (loft ? 19 : 24) + .16;
      let tD = 9, lane = 0;
      for (const q of O.on) {
        const qx = this.rx(S, q.x), qy = this.ry(S, q.y), v = 6.4 + q.e[TMP] * .06, dt = Math.max(0, hyp(qx - mx, qy - my) - .8) / v; if (dt < tD) tD = dt;
        if (!loft) { const u = clamp(((qx - hx) * (mx - hx) + (qy - hy) * (my - hy)) / (d * d), 0, 1); if (u > .12 && u < .93) { const dl = hyp(hx + (mx - hx) * u - qx, hy + (my - hy) * u - qy); lane += Math.exp(-(dl * dl) / (1.6 + u * bt * 5)); } }
      }
      const tA = thru ? Math.max(0, hyp(mx - this.rx(S, m.x), my - this.ry(S, m.y)) - .5) / (6.8 + m.e[TMP] * .066) : 0;
      const open = clamp(tD - Math.max(tA, bt * .55), -1, 1.2);
      const p = sig(2.95 + (vis - 58) / 17 - d * (loft ? .037 : .02) - pr * .62 - lane * 1.05 + open * 1.5 - (t.tempo - 50) * .0045 + (loft || thru ? (O.tac.press - 50) * .008 + (O.tac.line - 50) * (thru ? .009 : .003) : 0) - (thru ? .55 : 0) - (m.pos === 'ST' ? (mx > 76 ? 1.5 : .6) * (S.nst > 1 ? .3 : 1) : 0) + (mx > 76 && MIDF[m.pos] ? .35 : 0));
      const up = mx - hx;
      let u = p * this.val(mx, my) * (thru ? 1.18 : 1) - (1 - p) * lossV(loft ? mx : (hx + mx) / 2, my);
      u -= Math.abs(d - (9 + t.len * .3)) * .00013; u += up * (.00004 + t.tempo * .0000032); u += Math.abs(my - 34) * (t.wid - 50) * .0000032;
      if (m.pos === 'TW') u -= .004;
      opts.push({ k: 'pass', m, mx, my, d, p, loft, thru, bt, u, open });
    }
    // Dribbling
    {
      const gx = L - hx, gy = 34 - hy, wideRun = Math.abs(hy - 34) > 13 && hx < 88 && t.wid > 35 && (hx < 74 || Math.random() < .25 + t.wid * .005), g = hyp(gx, gy) || 1;
      const st = 5 + h.e[TMP] * .035, nx = clamp(hx + (wideRun ? st : gx / g * st), 1, 101), ny = clamp(hy + (wideRun ? 0 : gy / g * st) + rnd(-2, 2), 2, 66);
      let bl = 0; for (const q of O.on) { const d = hyp(this.rx(S, q.x) - nx, this.ry(S, q.y) - ny); bl += Math.exp(-(d * d) / 14); }
      const p = sig(2.7 + (h.e[TEC] * .6 + h.e[TMP] * .4 - 58) / 16 - bl * 1.45 - pr * .4);
      opts.push({ k: 'run', nx, ny, p, u: p * this.val(nx, ny) - (1 - p) * lossV(nx, ny) - .0012 - (h.pos === 'IV' ? .003 : 0) - (h.pos === 'TW' ? .02 : 0) });
    }
    // Ball halten
    opts.push({ k: 'hold', p: .97 - pr * .12, u: this.val(hx, hy) * (.93 - pr * .15) - .0014 - t.tempo * .00003 });
    // Flanke
    const inBox = S.on.filter(m => m !== h && m.pos !== 'TW' && this.rx(S, m.x) > 86 && Math.abs(this.ry(S, m.y) - 34) < 17).length;
    if (hx > 78 && Math.abs(hy - 34) > 14 && inBox) opts.push({ k: 'cross', u: .021 + inBox * .006 + (h.e[PAS] - 58) * .0004 + (t.wid - 50) * .0002 - pr * .004 });
    // Schuss
    const gd = hyp(L - hx, hy - 34);
    if (gd < 31) { const x = this.xg(hx, hy, pr); opts.push({ k: 'shot', u: x * .92 * Math.exp((h.e[SHO] - 60) / 45) - .006 + (gd < 14 ? .025 : gd > 17 ? .016 - pr * .012 : .01) }); }
    // Befreiungsschlag
    if (hx < 22 && pr > .7) opts.push({ k: 'clear', u: -.002 + (t.len - 45) * .00006 });

    const tau = .0056 * Math.exp((60 - vis) / 60), mxu = Math.max(...opts.map(o => o.u)); let z = 0;
    for (const o of opts) z += o.w = Math.exp((o.u - mxu) / tau);
    let r = Math.random() * z, o = opts[0]; for (const q of opts) { r -= q.w; if (r <= 0) { o = q; break; } }
    const pace = 1.16 - t.tempo * .0032;
    if (o.k === 'shot') return this.shoot(from, { pr });
    if (o.k === 'cross') return this.cross(from, false, pr);
    if (o.k === 'hold') {
      if (Math.random() > o.p && near) { h.lost++; near.tk++; O.st.tk++; this.give(near, O); return this.seg(.5, { ...from, k: 'tackle' }); }
      const [x, y] = this.abs(S, clamp(hx - pr * 1.6 + rnd(-1, 1), 1, 104), clamp(hy + rnd(-2, 2), 1, 67)); h.x = x; h.y = y; this.ball = { x, y }; return this.seg(.6 * pace, { ...from, k: 'run' });
    }
    if (o.k === 'run') {
      const [x, y] = this.abs(S, o.nx, o.ny);
      if (Math.random() < o.p) { h.x = x; h.y = y; this.ball = { x, y }; h.fit = Math.max(20, h.fit - .06); if (near && nd < 4) near.down = 1; return this.seg(.62, { ...from, k: 'run' }); }
      const w = this.nearest(O, x, y); h.lost++; w.tk++; O.st.tk++; if (Math.random() < .14 + O.tac.hard * .003) { h.lost--; w.tk--; O.st.tk--; h.x = x; h.y = y; this.ball = { x, y }; return this.foul(from, S, O, h, w, o.nx, o.ny); }
      this.give(w, O, (x + h.x) / 2, (y + h.y) / 2); return this.seg(.6, { ...from, k: 'tackle' });
    }
    if (o.k === 'clear') {
      const [x, y] = this.abs(S, clamp(hx + rnd(35, 55), 5, 90), rnd(8, 60)), a = this.nearest(S, x, y, h), d = this.nearest(O, x, y);
      const w = Math.random() < .34 + (a.e[PHY] - d.e[PHY]) / 120 ? a : d; this.give(w, w === a ? S : O, x, y); return this.seg(1.25, { ...from, k: 'air', arc: 9 });
    }
    // Pass ausführen
    h.pa++; S.st.pa++; const [tx, ty] = this.abs(S, o.mx, o.my), dur = (o.bt + .22) * pace;
    if (o.thru && Math.random() < .08 + O.tac.line * .0009) {
      S.st.of++; this.event('offside', S, o.m); const g = this.nearest(O, tx, ty); this.give(g, O, tx, ty); this.freeBall = true; return this.seg(1.1, { ...from, k: 'pass' });
    }
    if (Math.random() < o.p) {
      h.pok++; S.st.pok++; this.last = h; this.give(o.m, S, tx, ty); return this.seg(dur, { ...from, k: o.loft ? 'air' : 'pass', arc: o.loft ? 5 : 0, thru: o.thru });
    }
    h.lost++;
    if (Math.random() < .16 && (o.my < 14 || o.my > 54)) { // Einwurf
      const x = tx, y = o.my < 34 === !S.i ? .6 : W - .6, w = this.nearest(O, x, y); this.give(w, O, x, y); this.freeBall = true; return this.seg(1.2, { ...from, k: 'pass' });
    }
    const f = o.loft ? rnd(.88, 1.02) : rnd(.4, 1), x = from.x0 + (tx - from.x0) * f, y = from.y0 + (ty - from.y0) * f, w = this.nearest(O, x, y, null, true); w.tk += .5;
    this.give(w, O, x, y); return this.seg(dur * f + .15, { ...from, k: o.loft ? 'air' : 'pass', arc: o.loft ? 5 : 0 });
  }
  nearest(S, x, y, not, gk) { let b = null, bd = 1e9; for (const m of S.on) { if (m === not || (m.pos === 'TW' && !(gk && this.rx(S, x) < 17) && S.on.length > 1)) continue; const d = hyp(m.x - x, m.y - y); if (d < bd) { bd = d; b = m; } } return b || S.on[0]; }

  /* ---------- Abschluss ---------- */
  xg(x, y, pr) {
    const dx = Math.max(L - x, .5), dy = Math.abs(y - 34), d = hyp(dx, dy), th = Math.atan2(7.32 * dx, Math.max(dx * dx + dy * dy - 13.4, .1)), c = 2 * Math.atan(3.66 / d);
    return clamp((.70 * Math.exp(-d / 8.6) + .010) * (.3 + .7 * clamp(th / c, 0, 1)) * (1 - .3 * Math.min(pr || 0, 1.3)), .004, .8);
  }
  shoot(from, o) {
    const S = this.s[this.poss], O = this.s[1 - this.poss], h = this.h, g = this.gk(O), hx = this.rx(S, this.ball.x), hy = this.ry(S, this.ball.y);
    const sk = o.head ? h.e[PHY] * .5 + h.e[SHO] * .5 : o.pen ? h.e[SHO] * .8 + h.e[TEC] * .2 : o.fk ? h.e[TEC] * .5 + h.e[SHO] * .5 : h.e[SHO] * .75 + h.e[TEC] * .25;
    let x = o.pen ? .77 + (h.p.mor - 62) * .0012 : o.fk ? .055 : this.xg(hx, hy, o.pr) * (o.head ? 1.05 : 1);
    if (!o.pen) { // Verteidiger zwischen Ball und Tor: ein Konter gegen offene Abwehr ist mehr wert als ein Schuss durch viele Beine
      let n = 0; for (const m of O.on) if (m !== g) { const x1 = this.rx(S, m.x), y1 = this.ry(S, m.y), u = clamp((x1 - hx + 1) / Math.max(L - hx, 1), 0, 1); if (x1 > hx - 1 && Math.abs(y1 - (hy + (34 - hy) * u)) < 9) n++; }
      x *= clamp(Math.exp(-.13 * (n - 3.2)), .4, 1.7);
    }
    const q = Math.exp((sk - g.e[GKP]) / (o.pen ? 160 : 44)), pg = clamp(x * q * 1.08, .003, .93);
    S.st.sh++; h.sh++; S.st.xg += x; this.st = 'open';
    const block = !o.pen && !o.head && Math.random() < .1 + .15 * Math.min(o.pr || 0, 1) + (50 - O.tac.line) * .0014 + Math.max(0, 50 - O.tac.ment) * .0045, r = Math.random(), sot = Math.max(pg + .12, clamp(.34 + (sk - 58) / 180, .15, .62));
    const gx = S.i ? 0 : L, big = x > .2, dur = .3 + hyp(gx - this.ball.x, 34 - this.ball.y) / 34, by = 34 + rnd(-3.2, 3.2);
    const kd = { ...from, k: 'shot', arc: o.head ? 2 : o.fk ? 3 : 1 };
    if (!block && r < pg) {
      S.g++; S.st.sot++; h.g++; const as = this.last && this.last !== h && !o.pen && !o.fk && S.on.includes(this.last) ? this.last : null; if (as) as.a++;
      this.goals.push({ m: this.minute(), s: S.i, p: h.id, a: as ? as.id : null, pen: !!o.pen });
      this.event('goal', S, h, as, { how: o.pen ? 'pen' : o.fk ? 'fk' : o.head ? 'head' : hyp(L - hx, hy - 34) > 20 ? 'far' : 'box', xg: x });
      this.last = null; this.ball = { x: S.i ? -1.3 : L + 1.3, y: by };
      const sg = this.seg(dur, kd, { party: S.i, at: { x: h.x, y: h.y }, free: 1 }); this.poss = O.i; this.st = 'kick'; this.h = null; this.ball = { x: L / 2, y: W / 2 };
      sg.ball.x1 = S.i ? -1.3 : L + 1.3; sg.ball.y1 = by; sg.goal = S.i; return sg;
    }
    this.last = null;
    if (block) {
      this.event('block', S, h, null, { xg: x }); const w = this.nearest(O, (h.x + gx) / 2, (h.y + 34) / 2); w.tk++;
      if (Math.random() < .55) { this.ball = { x: gx + (S.i ? .5 : -.5), y: Math.random() < .5 ? 20 : 48 }; this.st = 'corner'; return this.seg(.8, kd); }
      this.give(w, O, h.x + (gx - h.x) * .3, h.y + (34 - h.y) * .3); return this.seg(.5, kd);
    }
    if (r < sot) {
      S.st.sot++; g.sv++; this.event(o.pen ? 'pensave' : 'save', S, h, g, { xg: x, big });
      if (Math.random() < .45) { this.ball = { x: gx + (S.i ? .4 : -.4), y: by < 34 ? 28 : 40 }; this.st = 'corner'; return this.seg(dur + .1, kd); }
      this.give(g, O, S.i ? 1.5 : L - 1.5, by); const sg = this.seg(dur + .2, kd); this.freeBall = true; return sg;
    }
    const post = Math.random() < .07; this.event(o.pen ? 'penmiss' : post ? 'post' : 'miss', S, h, null, { xg: x, big });
    this.ball = { x: gx + (S.i ? -1.5 : 1.5), y: post ? (by < 34 ? 30.2 : 37.8) : by < 34 ? rnd(22, 29) : rnd(39, 46) };
    const sg = this.seg(dur + .15, { ...kd, arc: 3 }); this.poss = O.i; this.st = 'gkick'; this.h = this.gk(O); return sg;
  }
  cross(from, corner, pr = 0) {
    const S = this.s[this.poss], O = this.s[1 - this.poss], h = this.h; this.st = 'open';
    const box = S.on.filter(m => m !== h && m.pos !== 'TW' && this.rx(S, m.x) > 84); h.pa++; S.st.pa++;
    const hd = m => m.e[PHY] * .7 + m.e[SHO] * .15 + m.e[TMP] * .15;
    for (const m of box) m.lot = hd(m) * .5 + rnd(26) - (m.pos === 'ST' ? 4 : 0) + (corner && m.pos === 'IV' ? 6 : 0);
    const a = box.sort((p, q) => q.lot - p.lot)[0], tx = rnd(92, 99), ty = rnd(27, 41), [x, y] = this.abs(S, tx, ty);
    const ds = O.on.filter(m => m.pos !== 'TW').map(m => [hyp(m.x - x, m.y - y), m]).sort((p, q) => p[0] - q[0]).slice(0, 3).map(z => z[1]);
    const d = ds.sort((p, q) => q.e[DEF] + q.e[PHY] - p.e[DEF] - p.e[PHY])[0], g = this.gk(O);
    if (a && Math.random() < sig(-.6 + (h.e[PAS] - 58) / 22 + (hd(a) - (d ? d.e[DEF] * .5 + d.e[PHY] * .5 : 40)) / 18 - (g.e[GKP] - 58) / 60 - pr * .3 + (corner ? -.25 : 0) + Math.min(box.length - 2, 2) * .12)) {
      h.pok++; S.st.pok++; this.last = h; this.give(a, S, x, y); this.st = 'head'; return this.seg(1, { ...from, k: 'air', arc: 6 });
    }
    h.lost++; const r = Math.random();
    if (r < .32) { this.ball = { x: S.i ? .5 : L - .5, y: ty < 34 ? 12 : 56 }; this.st = 'corner'; return this.seg(1, { ...from, k: 'air', arc: 6 }); }
    if (r < .54 || !d) { this.give(g, O, S.i ? 4 : L - 4, y); const sg = this.seg(1, { ...from, k: 'air', arc: 6 }); this.freeBall = true; return sg; }
    const [cx, cy] = this.abs(S, rnd(74, 88), rnd(15, 53)), s2 = Math.random() < .42 ? S : O, w = this.nearest(s2, cx, cy, h); this.give(w, s2, cx, cy); return this.seg(1.3, { ...from, k: 'air', arc: 6 });
  }
  foul(from, S, O, h, d, hx, hy) {
    O.st.fo++; d.fo++; const pen = hx > 88.5 && hy > 14 && hy < 54;
    if (pen && Math.random() < .84) { this.freeBall = true; return this.seg(.6, { ...from, k: 'run' }); } // Schiri lässt laufen
    this.event('foul', O, d, h, { pen }); const hard = O.tac.hard;
    if (Math.random() < (.115 + hard * .0014 + (pen ? .25 : 0)) * (d.calm ? .4 : 1)) {
      if (Math.random() < .012 + hard * .0003) this.red(O, d, false);
      else { d.yel++; O.st.ye++; if (d.yel === 2) this.red(O, d, true); else this.event('yellow', O, d); }
    }
    this.injury(h, .008, hard);
    if (pen) { this.event('pen', S, h); askPenalty(this, S); this.st = 'pen0'; this.poss = S.i; return this.seg(1.1, { ...from, k: 'dead' }); }
    this.freeBall = true; const gd = hyp(L - hx, hy - 34); if (gd < 27 && gd > 16 && Math.abs(hy - 34) < 17 && Math.random() < .6) this.st = 'fk';
    if (!S.on.includes(h)) this.give(this.nearest(S, h.x, h.y), S);
    return this.seg(1.2, { ...from, k: 'dead' });
  }
  red(s, m, second) { m.red = second ? 2 : 1; s.st.re++; m.to = this.minute(); s.on = s.on.filter(q => q !== m); s.off.push(m); this.event('red', s, m, null, { second }); if (m.pos === 'TW' && !s.human) this.gkFix(s); }
  injury(m, p, hard) {
    if (Math.random() > p * (.6 + hard * .01) * (1.6 - m.fit * .008)) return; const s = this.s.find(q => q.on.includes(m)); if (!s || m.inj) return;
    let r = Math.random() * sum(INJ_W), k = 0; while ((r -= INJ_W[k]) > 0) k++; const I = INJURIES[k]; this.hurtNow(m, I[0], rint(I[1], I[2]));
  }
  hurtNow(m, n, w) { const s = this.s.find(q => q.on.includes(m)); m.inj = [n, w]; this.note('inj', s, m); s.pendingInj = m; this.refresh(); }

  /* ---------- Wechsel und Taktik ---------- */
  sub(s, out, inn) {
    if (s.subs <= 0 || !s.on.includes(out) || !s.bench.includes(inn)) return false;
    s.subs--; const i = s.on.indexOf(out); Object.assign(inn, { k: out.k, pos: out.pos, sx: out.sx, sy: out.sy, from: this.minute(), x: L / 2 + (s.i ? 3 : -3), y: .3 }); inn.px = inn.x; inn.py = inn.y;
    s.on[i] = inn; s.bench = s.bench.filter(m => m !== inn); out.to = this.minute(); s.off.push(out); if (this.h === out) { this.h = inn; inn.x = inn.px = out.x; inn.y = inn.py = out.y; }
    if (this.last === out) this.last = null; if (s.pendingInj === out) s.pendingInj = null;
    this.note('sub', s, inn, out); this.refresh(); return true;
  }
  swap(a, b) { for (const k of ['k', 'pos', 'sx', 'sy']) [a[k], b[k]] = [b[k], a[k]]; this.refresh(); }
  setForm(s, form) {
    const slots = FORMATIONS[form], ps = s.on.map(m => ({ ...m.p, fit: m.fit, _m: m })); s.form = form;
    const xi = bestXI(ps, form); xi.forEach((p, k) => { if (!p) return; const m = p._m; m.k = k; [m.pos, m.sx, m.sy] = slots[k]; }); this.refresh();
  }
  gkFix(s) { const g = s.bench.find(m => m.p.pos === 'TW'), o = s.on.filter(m => m.pos !== 'TW').sort((a, b) => a.sx - b.sx).pop(); if (!o) return; const sl = FORMATIONS[s.form][0]; [o.pos, o.sx, o.sy, o.k] = [...sl, 0]; if (g && s.subs) this.sub(s, o, g); this.refresh(); }
  bestSub(s, m) { return s.bench.filter(b => !b.inj && (m.pos === 'TW') === (b.p.pos === 'TW')).sort((a, b) => strAt(b.p, m.pos) * (.72 + .28 * b.fit / 100) - strAt(a.p, m.pos) * (.72 + .28 * a.fit / 100))[0]; }
  manage(s) { // Co-Trainer beziehungsweise gegnerische Bank
    if (s.pendingInj) { const m = s.pendingInj; s.pendingInj = null; if (s.on.includes(m)) { const b = this.bestSub(s, m); if (b && s.subs) this.sub(s, m, b); } }
    const mn = this.half > 1 && this.half < 5 ? this.minute() : 0, stage = mn >= 100 ? 4 : mn >= 80 ? 3 : mn >= 70 ? 2 : mn >= 58 ? 1 : 0;
    if (stage <= s.managed) return; s.managed = stage;
    const diff = s.g - this.s[1 - s.i].g, n = stage === 1 || stage === 2 ? 2 : 1;
    const c = s.on.filter(m => m.pos !== 'TW').map(m => { const b = this.bestSub(s, m); return b ? { m, b, v: strAt(b.p, m.pos) * (.72 + .28 * b.fit / 100) - strAt(m.p, m.pos) * (.72 + .28 * m.fit / 100) + (m.yel ? 1.5 : 0) } : null; }).filter(Boolean).sort((a, b) => b.v - a.v);
    let k = 0; for (const q of c) { if (k >= n || !s.subs) break; if (q.v > -2.5 && s.bench.includes(q.b)) { this.sub(s, q.m, q.b); k++; } }
    if (!s.human) { const t = s.tac; if (diff < 0) { t.ment = clamp(t.ment + 14, 0, 92); t.press = clamp(t.press + 8, 0, 90); t.tempo = clamp(t.tempo + 8, 0, 90); } else if (diff > 0 && stage > 1) { t.ment = clamp(t.ment - 12, 12, 100); t.line = clamp(t.line - 8, 10, 100); } }
  }
  finish() { let n = 0; while (!this.over && n++ < 5000) this.step(); return this; }
  /* Schulnote 1 bis 6 */
  grade(m) {
    const s = this.s.find(q => q.on.includes(m) || q.off.includes(m)), o = this.s[1 - s.i], min = (m.to ?? this.minute()) - (m.from || 0);
    let n = 3.55 - m.g * .85 - m.a * .5 - m.tk * .055 + m.lost * .035 - (m.pok * .012) - m.sh * .03 + m.yel * .15 + (m.red ? 1.3 : 0);
    n -= clamp(s.g - o.g, -3, 3) * .17; if (m.pos === 'TW') n += o.g * .28 - m.sv * .16 - .1; else if (POSGROUP[m.pos] === 'ab') n += o.g * .14 - .15 - (o.g === 0 ? .3 : 0);
    n = 3.4 + (n - 3.4) * 1.35; if (min < 25) n = 3.5 + (n - 3.5) * .7; return clamp(Math.round(n * 2) / 2, 1, 6);
  }
}
