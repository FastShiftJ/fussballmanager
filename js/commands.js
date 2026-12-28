'use strict';
/* Entscheidungen eines Trainers, die die Welt verändern. Jeder Befehl prüft seine Angaben selbst und gilt für den
   gerade handelnden Trainer. Allein ruft die Oberfläche ihn direkt auf, im Mehrspieler führt ihn der Gastgeber aus.
   Ergebnis: { err } mit Begründung, { msg } mit Rückmeldung, bei Verhandlungen { neg }. */

const NEGS = new Map();                       // laufende Verhandlungen je Verein; die Schmerzgrenze bleibt hier
const KADER_MIN = 16, KADER_MAX = 30;
const whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const mine = id => { const p = whole(id, 1, 1e9) && G.pl[id]; return p && p.cl === G.me ? p : null; };
const GONE = { err: 'Das ist nicht mehr möglich.' };

/* Was die Oberfläche von einer Verhandlung wissen darf */
function negInfo(N) { const { ask, w, ...open } = N; return { neg: { ...open, msgs: N.msgs.slice() } }; }

const CMD = {
  /* Aufstellung, Taktik und Training: werden auf dem eigenen Gerät sofort geändert und dann als Ganzes gemeldet */
  plan(o) {
    if (!o || typeof o !== 'object') return GONE;
    if (FORM_KEYS.includes(o.form)) G.form = o.form;
    if (o.tac) G.tac = cleanTac(o.tac, G.tac);
    if (o.train && Object.hasOwn(TRAIN, o.train.f) && whole(o.train.i, 0, 2)) G.train = { f: o.train.f, i: o.train.i };
    G.auto = !!o.auto;
    const seen = new Set(), ids = l => (Array.isArray(l) ? l : []).map(id => { if (!mine(id) || seen.has(id)) return null; seen.add(id); return id; });
    if (Array.isArray(o.xi) && o.xi.length === 11) { G.xi = ids(o.xi); G.bench = ids(o.bench).filter(Boolean).slice(0, 9); }
    cleanLineup(); return {};
  },
  price(v) { const b = [28, 19, 12][my().lg]; if (!whole(v, Math.round(b * .4), Math.round(b * 2.2))) return GONE; G.fin.price = v; return {}; },
  ex(id, v) { const p = mine(id); if (!p || !whole(v, 0, 7) || (v && !p.ex && mySquad().filter(q => q.ex).length >= 4)) return GONE; p.ex = v; return {}; },
  tl(id) { const p = mine(id); if (!p) return GONE; p.tl = p.tl ? 0 : 1; return {}; },
  talk(id, k) { const p = mine(id); if (!p || !['lob', 'tadel', 'ver'].includes(k)) return GONE; const t = talk(p, k); return t ? { msg: t } : GONE; },
  fire(id) { const p = mine(id); if (!p) return GONE; if (mySquad().length <= KADER_MIN) return { err: 'Dein Kader wäre zu klein.' }; release(p); return {}; },
  neg(id) {
    const p = whole(id, 1, 1e9) && G.pl[id]; if (!p) return GONE; if (p.cl !== G.me && human(p.cl)) return { err: 'Diesen Spieler bekommst du nur von deinem Mitspieler.' };
    const N = openNeg(p); if (N.err) return N; NEGS.set(G.me, N); return negInfo(N);
  },
  bid(v, y) {
    const N = NEGS.get(G.me), p = N && G.pl[N.p]; if (!p || (N.own ? p.cl !== G.me : p.cl === G.me || human(p.cl)) || (N.st !== 'club' && N.st !== 'player')) return GONE;
    if (!whole(v, 1, 1e10)) return GONE;
    if (!N.own && mySquad().length >= KADER_MAX) return { err: 'Dein Kader ist voll (30 Spieler).' };
    if (N.st === 'club') bidClub(N, v);
    else { if (!whole(y, 1, 5)) return GONE; if (N.fee > G.fin.bal) return { err: 'Das Geld für die Ablöse ist nicht mehr auf dem Konto.' }; bidPlayer(N, v, y); }
    return negInfo(N);
  },
  negend() { NEGS.delete(G.me); return {}; },
  accept(id) { const o = G.offers.find(q => q.p === id); if (!o || !mine(id)) return GONE; if (mySquad().length <= KADER_MIN) return { err: 'Dein Kader wäre zu klein.' }; acceptOffer(o); return {}; },
  decline(id) { G.offers = G.offers.filter(o => o.p !== id); return {}; },
  counter(id, v) { const o = G.offers.find(q => q.p === id); if (!o || !whole(v, 1, 1e10)) return GONE; const r = counterOffer(o, v); if (r.gone) return { msg: r.t }; o.msg = r.t; return {}; },
  youth(id) { const i = G.youth.findIndex(p => p.id === id); if (i < 0) return GONE; const e = signYouth(i); return e ? { err: e } : {}; },
  noyouth(id) { G.youth = G.youth.filter(p => p.id !== id); return {}; },
  sponsor(i) { if (!whole(i, 0, 2) || !G.fin.spo[i]) return GONE; chooseSponsor(i); return { msg: 'Vertrag unterschrieben.' }; },
  build(k, i) { if (k === 's' ? !whole(i, 0, 3) : !Object.hasOwn(FAC, k)) return GONE; const e = build(k, i); return e ? { err: e } : {}; },
  press(i) { if (!G.press || !G.press.q || !whole(i, 0, 2)) return GONE; return answerPress(i); },
  job(c) { if (!G.sacked || !G.jobs.includes(c)) return GONE; if (human(c)) { G.jobs = G.jobs.filter(q => q !== c); if (!G.jobs.length) G.jobs = jobOffers(); return { err: 'Diesen Verein hat gerade jemand anderes übernommen.' }; } NEGS.delete(G.me); takeJob(c); return {}; },

  /* Transfers zwischen Mitspielern: Gebot, Gegenforderung, Einigung. G.deals gibt es nur beim Gastgeber. */
  offer(id, fee) {
    const p = whole(id, 1, 1e9) && G.pl[id]; if (!G.deals || !p || p.cl === G.me || !human(p.cl) || !whole(fee, 1, 1e10)) return GONE;
    if (!windowOpen()) return { err: 'Das Transferfenster ist geschlossen.' }; if (fee > G.fin.bal) return { err: 'So viel Geld ist nicht auf dem Konto.' };
    if (mySquad().length >= KADER_MAX) return { err: 'Dein Kader ist voll (30 Spieler).' };
    G.deals = G.deals.filter(d => d.p !== id || d.to !== G.me); G.deals.push({ id: G.pid++, p: id, from: p.cl, to: G.me, fee, ask: 0, w: 3 });
    newsTo(mgrOf(p.cl), 'markt', `${G.mgr} (${my().n}) bietet ${eur(fee)} für ${pname(p)}.`); return { msg: 'Gebot abgeschickt.' };
  },
  deal(id, k, v) {
    const d = G.deals && G.deals.find(q => q.id === id); if (!d || (d.from !== G.me && d.to !== G.me)) return GONE;
    const sell = d.from === G.me, other = sell ? d.to : d.from, p = G.pl[d.p], tell = t => newsTo(mgrOf(other), 'markt', t);
    if (!p || p.cl !== d.from || !human(other)) { G.deals = G.deals.filter(q => q !== d); return GONE; }
    if (k === 'no') { G.deals = G.deals.filter(q => q !== d); tell(sell ? `${my().n} lehnt dein Gebot für ${pname(p)} ab.` : `${my().n} zieht das Gebot für ${pname(p)} zurück.`); return {}; }
    if (k === 'ask') { if (!sell || !whole(v, 1, 1e10)) return GONE; d.ask = v; tell(`${my().n} fordert ${eur(v)} für ${pname(p)}.`); return { msg: 'Forderung abgeschickt.' }; }
    if (k !== 'yes' || (sell ? d.ask : !d.ask)) return GONE;       // zustimmen darf, wer gerade am Zug ist
    if (!windowOpen()) return { err: 'Das Transferfenster ist geschlossen.' };
    const fee = d.ask || d.fee, seller = mgrOf(d.from), buyer = mgrOf(d.to);
    if (squad(d.from).length <= KADER_MIN) return { err: sell ? 'Dein Kader wäre zu klein.' : 'Der andere Kader wäre zu klein.' };
    if (squad(d.to).length >= KADER_MAX) return { err: sell ? 'Der andere Kader ist voll.' : 'Dein Kader ist voll (30 Spieler).' };
    if (buyer.fin.bal < fee) return { err: sell ? 'Dein Mitspieler hat das Geld nicht mehr.' : 'So viel Geld ist nicht auf dem Konto.' };
    const pay = (M, x) => { M.fin.bal += x; M.fin.led.Transfers = (M.fin.led.Transfers || 0) + x; }; pay(buyer, -fee); pay(seller, fee);
    const t = `${pname(p)} wechselt für ${eur(fee)} von ${G.clubs[d.from].n} zu ${G.clubs[d.to].n}.`; newsTo(seller, 'markt', t); newsTo(buyer, 'markt', t);
    movePlayer(p, d.to, dealWage(p), 3); p.mor = clamp(p.mor + 6, 40, 90); forClub(d.to, () => { if (G.xi.includes(null)) cleanLineup(true); }); return { msg: 'Der Wechsel ist perfekt.' };
  },
};
const dealWage = p => Math.max(p.wage, Math.round(wageFor(p) * 1.1 / 50) * 50);
function cleanTac(t, old) { const o = {}; for (const { k } of TACTICS) o[k] = Number.isFinite(t && t[k]) ? clamp(Math.round(t[k]), 0, 100) : old[k]; return o; }
function runCmd(name, args) { return Object.hasOwn(CMD, name) && Array.isArray(args) ? CMD[name](...args) : GONE; }
