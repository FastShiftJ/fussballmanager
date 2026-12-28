'use strict';
/* Pressekonferenzen. Alle paar Wochen fragt die Presse nach etwas, das gerade wirklich passiert ist.
   G.press = { q: { k, a: {…} } | null, at: frühester Spieltag der nächsten Frage, prom: { d } | null, last: [zuletzt gestellte], res }
   Wirkungen: team (Laune aller), pl (Laune des Genannten), board (Vertrauen), fans (Anteil), prom (Versprechen für das nächste Ligaspiel). */

const newPress = () => ({ q: null, at: 2, prom: null, last: [], res: null });
const PRESS = {
  krise: { q: a => `${a.n} Niederlagen in Folge. Sind Sie noch der Richtige für diesen Verein?`, o: [
    ['Ja. Und am nächsten Spieltag gewinnen wir.', { team: 3, board: 1, prom: 1 }, 'Die Schlagzeile steht: Trainer verspricht den Sieg.'],
    ['Ich übernehme die Verantwortung. Die Spieler geben alles.', { team: 5, board: -2 }, 'Die Mannschaft rechnet dir das hoch an.'],
    ['Einige Spieler müssen sich hinterfragen.', { team: -5, board: 2, fans: .004 }, 'Die Tribüne nickt, die Kabine nicht.']] },
  serie: { q: a => `${a.n} Siege hintereinander! Wo führt das noch hin?`, o: [
    ['Ganz nach oben. Wir gewinnen auch das nächste Spiel.', { team: 3, fans: .008, prom: 1 }, 'Die Fans singen deinen Namen. Jetzt musst du liefern.'],
    ['Wir denken von Spiel zu Spiel.', { board: 1.5 }, 'Der Vorstand mag solche Sätze.'],
    ['Das ist allein das Verdienst der Mannschaft.', { team: 4 }, 'In der Kabine hängt das Zitat schon an der Wand.']] },
  top: { q: a => `Als Nächstes geht es gegen ${a.c}, den direkten Nachbarn in der Tabelle. Nervös?`, o: [
    ['Nervös sind nur die anderen. Wir gewinnen.', { team: 3, fans: .006, prom: 1 }, 'Eine Ansage, die auch der Gegner liest.'],
    ['Ein starker Gegner. Ein Punkt wäre in Ordnung.', { team: -2, board: -1 }, 'Klingt vernünftig, aber niemand springt vor Freude auf.'],
    ['Wir haben einen Plan und viel Respekt.', { team: 1, board: 1 }, 'Solide geantwortet. Die Presse gähnt höflich.']] },
  jung: { q: a => `${a.p} ist erst ${a.n} und spielt groß auf. Wird aus ihm ein Star?`, p: 1, o: [
    ['Er kann einer der Besten des Landes werden.', { pl: 9, fans: .005, team: -1 }, 'Er strahlt. Ein paar Ältere verdrehen die Augen.'],
    ['Er soll in Ruhe weiterlernen.', { pl: 2, board: 1 }, 'Eine kluge Antwort. Sein Berater hätte gern mehr gehört.'],
    ['Er hat noch viel Arbeit vor sich.', { pl: -5, team: 2 }, 'Er schluckt kurz. Die Älteren finden es richtig.']] },
  bank: { q: a => `${a.p} sitzt meist draußen und wirkt unzufrieden. Gibt es Streit?`, p: 1, o: [
    ['Nein. Er bekommt bald seine Chance.', { pl: 8 }, 'Er wird dich daran messen.'],
    ['Wer spielen will, muss sich zeigen.', { pl: -6, team: 3 }, 'Hart, aber die Stammspieler nicken.'],
    ['Wenn er gehen möchte, reden wir darüber.', { pl: -9, board: 2 }, 'Der Vorstand rechnet schon mit der Ablöse.']] },
  tor: { q: a => `${a.p} trifft und trifft, schon ${a.n} Saisontore. Müssen Sie Angst haben, ihn zu verlieren?`, p: 1, o: [
    ['Er bleibt. Punkt.', { pl: 5, fans: .007, board: -1 }, 'Die Fans jubeln. Der Vorstand hätte gern Spielraum behalten.'],
    ['Jeder Spieler hat seinen Preis.', { pl: -4, board: 3 }, 'Der Vorstand lächelt, der Torjäger nicht.'],
    ['Ohne seine Mitspieler träfe er nicht.', { pl: -1, team: 3 }, 'Die Vorlagengeber freuen sich.']] },
  pokal: { q: a => `Im Pokal wartet ${a.c} aus der ${a.n}. Liga. Wie wichtig ist Ihnen der Wettbewerb?`, o: [
    ['Wir wollen ins Finale.', { team: 3, fans: .006 }, 'Pokalfieber in der Stadt.'],
    ['Die Liga geht vor. Vielleicht rotieren wir.', { board: 1.5, fans: -.004 }, 'Vernünftig, sagen die einen. Schade, sagen die anderen.'],
    ['Für solche Abende spielt man Fußball.', { team: 4 }, 'Die Spieler können es kaum erwarten.']] },
  minus: { q: () => 'Der Verein steckt in den roten Zahlen. Wer trägt die Schuld?', o: [
    ['Ich habe zu viel gewollt. Wir sparen jetzt.', { board: 3, team: -2 }, 'Der Vorstand atmet auf.'],
    ['Erfolg kostet Geld. Das wird sich auszahlen.', { board: -3, team: 3 }, 'Mutig. Im Vorstandszimmer wird es laut.'],
    ['Über Zahlen rede ich nicht öffentlich.', { board: 1 }, 'Die Kameras klicken, die Antwort bleibt offen.']] },
  fans: { q: a => `Zuletzt kamen nur ${a.n} Zuschauer. Haben die Fans das Vertrauen verloren?`, o: [
    ['Wir holen sie zurück, mit einem Sieg im nächsten Spiel.', { fans: .012, prom: 1 }, 'Die Vorfreude steigt. Der Druck auch.'],
    ['Wir brauchen jeden Einzelnen. Kommt vorbei!', { fans: .008 }, 'Ein paar Hundert nehmen dich beim Wort.'],
    ['Wer nur bei Siegen kommt, ist kein Fan.', { fans: -.012, team: 2 }, 'Autsch. Die Kurve antwortet mit einem Spruchband.']] },
  platz: { q: a => `Platz ${a.n}, der Vorstand wollte mehr. Wie groß ist der Druck?`, o: [
    ['Wir erreichen unser Ziel. Darauf mein Wort.', { board: 3, team: -2 }, 'Der Vorstand hat genau zugehört.'],
    ['Druck gehört dazu. Ich schlafe gut.', { team: 2 }, 'Gelächter im Presseraum. Die Lockerheit steckt an.'],
    ['Das Ziel war von Anfang an zu hoch.', { board: -5, team: 4 }, 'Die Mannschaft ist erleichtert, der Vorstand sauer.']] },
  gut: { q: a => `Platz ${a.n}, besser als alle erwartet haben. Ändern Sie das Saisonziel?`, o: [
    ['Ja. Jetzt wollen wir mehr.', { team: 4, fans: .006, board: 1 }, 'Ein Raunen geht durch den Saal.'],
    ['Nein, wir bleiben auf dem Boden.', { board: 2 }, 'Der Vorstand nickt zufrieden.'],
    ['Fragen Sie mich im Frühling noch einmal.', { team: 1, fans: .002 }, 'Alle lachen. Thema elegant umschifft.']] },
  neu: { q: a => `Mit ${a.p} haben Sie sich verstärkt. Was darf man von ihm erwarten?`, p: 1, o: [
    ['Er hilft uns sofort weiter.', { pl: 6, team: -1 }, 'Er macht sich gleich an die Arbeit.'],
    ['Er bekommt alle Zeit, die er braucht.', { pl: 3 }, 'Ein sanfter Einstieg.'],
    ['Auch er muss sich erst einen Platz verdienen.', { pl: -3, team: 4 }, 'Die Etablierten fühlen sich ernst genommen.']] },
};
/* Sucht nach jedem Spiel ein Thema, das zur Lage passt. */
function pressWeek(cup) {
  const S = G.press; if (!S) return; if (S.q && !cup) S.q = null; if (S.q || G.sacked || G.phaseEnd || G.md >= WEEKS - 1 || G.md < S.at) return;
  const tb = table(my().lg), r = rankOf(G.me, tb), row = tb[r - 1], F = row.f, run = x => { let n = 0; for (let i = F.length - 1; i >= 0 && F[i] === x; i--) n++; return n; }, sq = mySquad(), c = [];
  const add = (k, w, a = {}) => { if (!S.last.includes(k)) c.push([k, w, a]); };
  if (run('N') >= 3) add('krise', 9, { n: run('N') }); if (run('S') >= 3) add('serie', 7, { n: run('S') });
  const f = fixtureOf(G.me, G.md), o = f[0] === G.me ? f[1] : f[0], ro = rankOf(o, tb); if (G.md > 5 && Math.abs(ro - r) <= 1) add('top', 4, { c: G.clubs[o].n });
  const j = sq.filter(p => p.age <= 20 && p.s.m >= 3 && p.last && p.last <= 2.5).sort((a, b) => a.last - b.last)[0]; if (j) add('jung', 5, { id: j.id, p: pname(j), n: j.age });
  const u = sq.filter(p => p.mor < 36 && !p.inj).sort((a, b) => str(b) - str(a))[0]; if (u && G.md > 4) add('bank', 5, { id: u.id, p: pname(u) });
  const t = sq.slice().sort((a, b) => b.s.g - a.s.g)[0]; if (t && t.s.g >= 7) add('tor', 4, { id: t.id, p: pname(t), n: t.s.g });
  const q = G.cup && cupFix(G.me); if (q && G.md >= G.cup.days[G.cup.r] - 1) { const e = G.clubs[q[q[0] === G.me ? 1 : 0]]; add('pokal', 5, { c: e.n, n: e.lg + 1 }); }
  if (G.fin.bal < 0) add('minus', 5); const at = G.board.att.at(-1); if (at && at < my().fans * .72) add('fans', 4, { n: at.toLocaleString('de-DE') });
  const goal = G.board.goals[0].v; if (G.md > 7 && r > goal + 2) add('platz', 4, { n: r }); if (G.md > 7 && r < goal - 1) add('gut', 4, { n: r });
  const nw = sq.find(p => p.id === S.neu); if (nw) add('neu', 6, { id: nw.id, p: pname(nw) }); S.neu = 0;
  if (!c.length) return; let z = Math.random() * sum(c, x => x[1]), w = c[0]; for (const x of c) if ((z -= x[1]) <= 0) { w = x; break; }
  S.q = { k: w[0], a: w[2] }; S.last = [w[0], ...S.last].slice(0, 4); S.at = G.md + rint(2, 4); S.res = null;
}
function answerPress(i) {
  const S = G.press, q = S.q, T = PRESS[q.k], [, e, x] = T.o[i], p = q.a.id && G.pl[q.a.id], fx = []; S.q = null;
  const word = (v, n) => fx.push(`${v > 0 ? '+' : '−'} ${n}`);
  if (e.team) { for (const m of mySquad()) m.mor = clamp(m.mor + e.team, 5, 99); word(e.team, 'Laune der Mannschaft'); }
  if (e.pl && p && p.cl === G.me) { p.mor = clamp(p.mor + e.pl, 5, 99); word(e.pl, `Laune von ${p.ln}`); }
  if (e.board) { conf(e.board); word(e.board, 'Vertrauen des Vorstands'); } if (e.fans) { my().fans = Math.round(my().fans * (1 + e.fans)); word(e.fans, 'Fans'); }
  if (e.prom) { S.prom = { d: G.md }; fx.push('Versprechen: nächstes Ligaspiel gewinnen'); } S.res = { x, fx }; return {};
}
/* Versprochenen Sieg einlösen. Liefert true, false oder null, wenn nichts versprochen war. */
function pressPromise(pts) {
  const S = G.press; if (!S || !S.prom) return null; S.prom = null; const ok = pts === 3;
  for (const m of mySquad()) m.mor = clamp(m.mor + (ok ? 3 : -3), 5, 99); conf(ok ? 3.5 : -4); my().fans = Math.round(my().fans * (ok ? 1.01 : .99));
  news('verein', ok ? 'Versprochen und gehalten: Die Presse feiert deinen angekündigten Sieg.' : 'Der angekündigte Sieg blieb aus. Die Presse erinnert dich genüsslich daran.'); return ok;
}
