'use strict';
/* Grunddaten: Hilfsfunktionen, erfundene Namen, Vereine, Positionen, Formationen */

const STUDIO = 'Fast-Shift_J Studios';

/* ---------- Hilfen ---------- */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sig = x => 1 / (1 + Math.exp(-x));
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const rint = (a, b) => Math.floor(rnd(a, b + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.0;
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sum = (a, f = x => x) => a.reduce((s, x) => s + f(x), 0);

/* ---------- Attribute und Positionen ---------- */
const ATTR = ['Tempo', 'Technik', 'Passen', 'Abschluss', 'Zweikampf', 'Physis', 'Torwart'];
const [TMP, TEC, PAS, SHO, DEF, PHY, GKP] = [0, 1, 2, 3, 4, 5, 6];
const POS = ['TW', 'LV', 'IV', 'RV', 'DM', 'ZM', 'OM', 'LA', 'RA', 'ST'];
const POSNAME = { TW: 'Torwart', LV: 'Linksverteidiger', IV: 'Innenverteidiger', RV: 'Rechtsverteidiger', DM: 'Defensives Mittelfeld', ZM: 'Zentrales Mittelfeld', OM: 'Offensives Mittelfeld', LA: 'Linksaußen', RA: 'Rechtsaußen', ST: 'Stürmer' };
const POSGROUP = { TW: 'tw', LV: 'ab', IV: 'ab', RV: 'ab', DM: 'mf', ZM: 'mf', OM: 'mf', LA: 'an', RA: 'an', ST: 'an' };
/* Gewicht jedes Attributs je Position (Summe 1) */
const WGT = {
  TW: [.03, 0, .06, 0, .03, .08, .80],
  IV: [.12, .06, .12, 0, .45, .25, 0],
  LV: [.25, .15, .18, 0, .30, .12, 0],
  RV: [.25, .15, .18, 0, .30, .12, 0],
  DM: [.08, .16, .26, 0, .32, .18, 0],
  ZM: [.08, .24, .34, .08, .14, .12, 0],
  OM: [.14, .32, .28, .20, 0, .06, 0],
  LA: [.30, .28, .16, .20, 0, .06, 0],
  RA: [.30, .28, .16, .20, 0, .06, 0],
  ST: [.18, .16, .06, .42, 0, .18, 0],
};
/* Wie vertraut ist ein Spieler auf einer fremden Position? */
const FAM = {
  TW: {}, IV: { DM: .92, LV: .88, RV: .88, ZM: .82 }, LV: { RV: .92, LA: .9, IV: .87, DM: .85, ZM: .84, RA: .84 },
  RV: { LV: .92, RA: .9, IV: .87, DM: .85, ZM: .84, LA: .84 }, DM: { ZM: .96, IV: .92, OM: .86, LV: .84, RV: .84 },
  ZM: { DM: .95, OM: .95, LA: .86, RA: .86, LV: .8, RV: .8 }, OM: { ZM: .95, LA: .93, RA: .93, ST: .91, DM: .84 },
  LA: { RA: .95, OM: .93, ST: .92, LV: .84, ZM: .86 }, RA: { LA: .95, OM: .93, ST: .92, RV: .84, ZM: .86 },
  ST: { OM: .91, LA: .92, RA: .92, ZM: .8 },
};
const fam = (from, to) => from === to ? 1 : (from === 'TW' || to === 'TW') ? .35 : (FAM[from][to] || .74);
const strAt = (p, pos) => { const w = WGT[pos]; let s = 0; for (let i = 0; i < 7; i++) s += w[i] * p.a[i]; return s * fam(p.pos, pos); };
const str = p => strAt(p, p.pos);

/* ---------- Formationen: [Position, x Meter vom eigenen Tor, y Meter von links] ---------- */
const FORMATIONS = {
  '4-4-2': [['TW', 4, 34], ['LV', 24, 9], ['IV', 21, 25], ['IV', 21, 43], ['RV', 24, 59], ['LA', 50, 9], ['ZM', 43, 26], ['ZM', 43, 42], ['RA', 50, 59], ['ST', 70, 26], ['ST', 70, 42]],
  '4-3-3': [['TW', 4, 34], ['LV', 25, 9], ['IV', 21, 25], ['IV', 21, 43], ['RV', 25, 59], ['DM', 37, 34], ['ZM', 47, 21], ['ZM', 47, 47], ['LA', 66, 11], ['ST', 72, 34], ['RA', 66, 57]],
  '4-2-3-1': [['TW', 4, 34], ['LV', 25, 9], ['IV', 21, 25], ['IV', 21, 43], ['RV', 25, 59], ['DM', 40, 25], ['DM', 40, 43], ['LA', 62, 11], ['OM', 60, 34], ['RA', 62, 57], ['ST', 72, 34]],
  '3-5-2': [['TW', 4, 34], ['IV', 21, 18], ['IV', 20, 34], ['IV', 21, 50], ['LA', 43, 7], ['ZM', 44, 24], ['DM', 37, 34], ['ZM', 44, 44], ['RA', 43, 61], ['ST', 70, 26], ['ST', 70, 42]],
  '5-3-2': [['TW', 4, 34], ['LV', 31, 7], ['IV', 20, 21], ['IV', 19, 34], ['IV', 20, 47], ['RV', 31, 61], ['ZM', 46, 20], ['DM', 39, 34], ['ZM', 46, 48], ['ST', 70, 26], ['ST', 70, 42]],
  '3-4-3': [['TW', 4, 34], ['IV', 21, 18], ['IV', 20, 34], ['IV', 21, 50], ['LV', 42, 8], ['ZM', 43, 27], ['ZM', 43, 41], ['RV', 42, 60], ['LA', 66, 14], ['ST', 72, 34], ['RA', 66, 54]],
};
const FORM_KEYS = Object.keys(FORMATIONS);

/* ---------- Taktikregler ---------- */
const TACTICS = [
  { k: 'ment', n: 'Ausrichtung', lo: 'defensiv', hi: 'offensiv', d: 'Mehr Spieler rücken mit auf. Dafür fehlt hinten die Absicherung bei Kontern.' },
  { k: 'press', n: 'Pressing', lo: 'abwartend', hi: 'aggressiv', d: 'Mehr Ballgewinne weit vorn. Kostet Kondition und öffnet Räume, wenn der Gegner lange Bälle spielt.' },
  { k: 'line', n: 'Abwehrlinie', lo: 'tief', hi: 'hoch', d: 'Hoch macht das Feld eng und stellt Abseits. Schnelle Stürmer laufen dir aber in den Rücken.' },
  { k: 'tempo', n: 'Spieltempo', lo: 'ruhig', hi: 'schnell', d: 'Schneller nach vorn, dafür mehr Fehlpässe. Ruhig hält den Ball und schont die Beine.' },
  { k: 'len', n: 'Passlänge', lo: 'kurz', hi: 'lang', d: 'Lange Bälle überspielen Pressing. Kurze Pässe kommen eher an, brauchen aber Technik.' },
  { k: 'wid', n: 'Breite', lo: 'eng', hi: 'breit', d: 'Breit bringt Flanken und zieht den Gegner auseinander. Eng stärkt das Zentrum.' },
  { k: 'hard', n: 'Härte', lo: 'fair', hi: 'hart', d: 'Gewinnt mehr Zweikämpfe, bringt aber Fouls, Karten und Verletzungen.' },
];
const DEFTAC = () => ({ ment: 50, press: 50, line: 50, tempo: 50, len: 45, wid: 50, hard: 40 });
const PRESETS = {
  Ausgewogen: DEFTAC(),
  Ballbesitz: { ment: 55, press: 60, line: 62, tempo: 32, len: 18, wid: 60, hard: 35 },
  Konter: { ment: 35, press: 35, line: 28, tempo: 78, len: 62, wid: 50, hard: 48 },
  Gegenpressing: { ment: 65, press: 88, line: 72, tempo: 70, len: 38, wid: 45, hard: 58 },
  Flügelspiel: { ment: 58, press: 50, line: 50, tempo: 58, len: 50, wid: 90, hard: 42 },
  'Tief stehen': { ment: 22, press: 32, line: 26, tempo: 38, len: 48, wid: 38, hard: 52 },
};

/* ---------- Vereine: frei erfundene Orte. [Name, Kürzel, Farbe 1, Farbe 2, Stadion] ---------- */
const CLUBS = [
  ['FC Sturmhaven', 'STU', '#0d3b8c', '#ffffff', 'Sturmdeich-Arena'], ['TSV Kupferau', 'KUP', '#a8441f', '#f7e3cf', 'Hüttenpark'],
  ['SC Nebelbrück', 'NEB', '#5c6b7a', '#ffffff', 'Stadion an der Brücke'], ['Falkenmoorer SV', 'FAM', '#6d1f2c', '#e9c46a', 'Horststadion'],
  ['SV Silberfurt', 'SIL', '#c7ced6', '#1b1f2a', 'Münzwiese'], ['Drachenrieder FC', 'DRA', '#1c7a3e', '#f4d03f', 'Drachengrube'],
  ['SpVgg Wolkenstedt', 'WOL', '#69b7e8', '#ffffff', 'Wolkenkranz'], ['FC Eisenmark', 'EIS', '#20242b', '#d8332a', 'Hochofen-Arena'],
  ['TuS Sonnenwarft', 'SON', '#f6c21c', '#1a3e72', 'Warftstadion'], ['SC Rabenquell', 'RAB', '#111111', '#ffffff', 'Rabennest'],
  ['SV Goldenbruch', 'GOL', '#c99a1c', '#3a1010', 'Bruchkante'], ['VfR Tannengrund', 'TAN', '#0e5136', '#ffffff', 'Waldstadion am Grund'],
  ['FC Mondscheid', 'MON', '#3b2a75', '#e6e0ff', 'Sichelpark'], ['SC Bernsteinhall', 'BER', '#e08a1e', '#23160a', 'Bernsteinhalle'],
  ['TSV Donnerfels', 'DON', '#c21f2e', '#ffffff', 'Felsenkessel'], ['SV Kranichsund', 'KRA', '#0f8f96', '#ffffff', 'Sundstadion'],
  ['FC Hirschwinkel', 'HIR', '#7a4a26', '#f3ead9', 'Geweihpark'], ['Glutheimer SC', 'GLU', '#e3421b', '#ffd9a0', 'Aschenring'],
  ['SV Flammersee', 'FLA', '#d6382c', '#1d3557', 'Seeblick-Stadion'], ['SC Winterlohe', 'WIN', '#e8f1f7', '#2a6fa3', 'Frostfeld'],
  ['TSV Ahornstett', 'AHO', '#b5222b', '#f5f0e6', 'Ahornallee'], ['FC Funkenthal', 'FUN', '#f2d024', '#111111', 'Funkenflug-Arena'],
  ['SV Ottersiel', 'OTT', '#2b6d5c', '#e8d9b5', 'Sielplatz'], ['SpVgg Schiefergrat', 'SCH', '#3f4a56', '#9fd0c0', 'Am Schieferbruch'],
  ['TuS Mühlenkoog', 'MÜH', '#1e5fae', '#f4c430', 'Flügelwiese'], ['SC Distelrade', 'DIS', '#8e3f8a', '#ffffff', 'Distelfeld'],
  ['FC Nordfirn', 'NOR', '#0b2e59', '#8fd3f4', 'Gletscherpark'], ['VfL Zinnhafen', 'ZIN', '#7c8894', '#b3272d', 'Kaistadion'],
  ['SV Bärenklamm', 'BÄR', '#4b2e1e', '#ffffff', 'Klammkessel'], ['TSV Weidenpfuhl', 'WEI', '#6aa52f', '#ffffff', 'Weidenring'],
  ['FC Kohlenried', 'KOH', '#1a1a1a', '#f0b323', 'Zechenplatz'], ['SC Morgenrade', 'MOR', '#f07f8c', '#3a2140', 'Frührotstadion'],
  ['Sternbrugger FC', 'STE', '#12224f', '#ffffff', 'Sternwarte'], ['SV Dachsweiher', 'DAC', '#ffffff', '#111111', 'Am Dachsbau'],
  ['TuS Leuchtermünde', 'LEU', '#cf2f3b', '#ffffff', 'Leuchtturmwiese'], ['FC Kieselgrund', 'KIE', '#bfa67a', '#22333b', 'Kieselring'],
  ['SV Regenbeek', 'REG', '#33658a', '#e4eef5', 'Regenwiese'], ['TSV Krähenhude', 'KRÄ', '#22223b', '#c9ada7', 'Hudeplatz'],
  ['FC Fuchsdorn', 'FUC', '#d9571e', '#ffffff', 'Dornbusch-Stadion'], ['SC Muschelhorst', 'MUS', '#f3e1d3', '#c0504d', 'Strandkampfbahn'],
  ['SpVgg Espenlohn', 'ESP', '#4f8a5b', '#f7f3d6', 'Espenhain'], ['SV Basaltingen', 'BAS', '#2e2e38', '#7fb7be', 'Säulenpark'],
  ['VfR Quarzhofen', 'QUA', '#e6e6ea', '#7b2d8b', 'Kristallfeld'], ['TuS Luchsfelde', 'LUC', '#b9852f', '#1f1f1f', 'Pinselohr-Platz'],
  ['FC Marderbüll', 'MAR', '#5a3a2a', '#f2c14e', 'Büllkamp'], ['SC Nesselwarde', 'NES', '#2f7d32', '#111111', 'Nesselfeld'],
  ['TSV Pfauenhag', 'PFA', '#006d77', '#ffdd4a', 'Pfauenrad'], ['SV Reiherbrook', 'REI', '#8fa3b0', '#14213d', 'Brookstadion'],
  ['FC Salzkoog', 'SAL', '#ffffff', '#0077b6', 'Salzwiesen'], ['SpVgg Torfwerder', 'TOR', '#5b4636', '#a7c957', 'Torfstich'],
  ['SC Uhlenquell', 'UHL', '#4a306d', '#f2e9e4', 'Eulennest'], ['TuS Veilchenau', 'VEI', '#7b4fb5', '#ffffff', 'Veilchenwiese'],
  ['SV Wachtelsiel', 'WAC', '#9c6b3f', '#fff3d6', 'Wachtelschlag'], ['FC Zirbenkofel', 'ZIR', '#1b4332', '#ffb4a2', 'Zirbenalm'],
];
const LEAGUES = ['Erste Liga', 'Zweite Liga', 'Dritte Liga'];

/* ---------- Spielernamen: Nachnamen werden aus Silben zusammengesetzt ---------- */
const NAMES = [
  { f: ['Jonte', 'Emil', 'Tjark', 'Leif', 'Bennet', 'Hannes', 'Malte', 'Ruben', 'Fiete', 'Anton', 'Karl', 'Lasse', 'Till', 'Oskar', 'Jaron', 'Mats', 'Piet', 'Konrad', 'Linus', 'Henri', 'Veit', 'Arvid', 'Corvin', 'Eike'], a: ['Brenn', 'Olden', 'Wacker', 'Grau', 'Hassel', 'Lohr', 'Kessel', 'Ribben', 'Dorn', 'Hüls', 'Mark', 'Stolt', 'Tann', 'Vier', 'Quell', 'Birk', 'Rauh', 'Sand', 'Ehren', 'Finken', 'Ahl', 'Bock', 'Deich', 'Elm', 'Flach', 'Gries', 'Heide', 'Immen', 'Kolk', 'Lüders', 'Moor', 'Nord', 'Ohl', 'Pohl', 'Reet', 'Schil', 'Trend', 'Ucker', 'Wies', 'Zander'], b: ['hagen', 'loh', 'brink', 'kötter', 'mey', 'rath', 'wedder', 'stieg', 'kamper', 'dorff', 'holt', 'garten', 'busch', 'siek', 'möller', 'lind', 'becke', 'fort', 'horst', 'klint', 'rode', 'wisch', 'tjen', 'sen'] },
  { f: ['Eirik', 'Søren', 'Nils', 'Torben', 'Anders', 'Mikkel', 'Sverre', 'Oluf', 'Joakim', 'Halvar'], a: ['Hav', 'Bjerg', 'Stor', 'Lund', 'Vest', 'Skov', 'Fjell', 'Grøn', 'Ask', 'Ulv', 'Sand', 'Elv', 'Nord', 'Hegg'], b: ['strøm', 'vik', 'dahl', 'gaard', 'nesset', 'berget', 'holm', 'rud', 'mark'] },
  { f: ['Milo', 'Darko', 'Jarek', 'Tomasz', 'Ivo', 'Luka', 'Zoran', 'Pavel', 'Bojan', 'Kamil'], a: ['Vesel', 'Kor', 'Drag', 'Mil', 'Stan', 'Bor', 'Jaro', 'Pet', 'Rad', 'Zel', 'Hor', 'Klim', 'Sob', 'Tes'], b: ['anko', 'ovarić', 'imski', 'enović', 'ulec', 'avin', 'ošek', 'ikov', 'arz'] },
  { f: ['Rui', 'Mateo', 'Iago', 'Tiago', 'Nuno', 'Pablo', 'Davi', 'Bruno', 'Elio', 'Andrés'], a: ['Mar', 'Sal', 'Cor', 'Val', 'Pel', 'Bar', 'Tor', 'Fer', 'Alm', 'Ser', 'Qui', 'Lor', 'Ped', 'Nev'], b: ['ventes', 'daneiro', 'quilha', 'medas', 'zuela', 'rovez', 'tinho', 'candor', 'beiras'] },
  { f: ['Kofi', 'Amadou', 'Sekou', 'Issa', 'Moussa', 'Yaw', 'Ousmane', 'Kwame', 'Idris', 'Babacar'], a: ['Dia', 'Kou', 'Ama', 'Toure', 'Seko', 'Bala', 'Nia', 'Oba', 'Mba', 'Fof', 'Ado', 'Kwa', 'Sam', 'Tan'], b: ['longa', 'kande', 'tey', 'bouma', 'nadé', 'ssoko', 'rewa', 'mani', 'goro'] },
  { f: ['Emre', 'Can', 'Levent', 'Tarik', 'Cem', 'Yunus', 'Deniz', 'Selim', 'Kaan', 'Baris'], a: ['Ak', 'Kara', 'Yıl', 'Tek', 'Gün', 'Demir', 'Öz', 'Alt', 'Boz', 'Kay', 'Er', 'Taş', 'Çel', 'Uz'], b: ['dalan', 'soylu', 'kaner', 'bulut', 'tepeli', 'ışan', 'göller', 'maner'] },
  { f: ['Luc', 'Rémi', 'Matteo', 'Enzo', 'Théo', 'Gianni', 'Nino', 'Basile', 'Sandro', 'Loris'], a: ['Mont', 'Bell', 'Car', 'Ros', 'Vent', 'Lam', 'Font', 'Gar', 'Mor', 'Dur', 'Bas', 'Cour', 'Tav', 'Vil'], b: ['avelli', 'erand', 'ignac', 'ettoni', 'oulier', 'andrier', 'ucchio', 'esson', 'aldin'] },
];
const usedNames = new Set(); // vermeidet doppelte Nachnamen, solange es geht
function newName() {
  for (let i = 0; i < 12; i++) { const n = rawName(); if (!usedNames.has(n[1]) || i === 11) { usedNames.add(n[1]); if (usedNames.size > 1400) usedNames.clear(); return n; } }
}
function rawName() {
  const g = Math.random() < .5 ? NAMES[0] : pick(NAMES);
  return [pick(g.f), pick(g.a) + pick(g.b)];
}
const INJURIES = [['Prellung', 1, 1], ['Zerrung', 1, 3], ['Muskelfaserriss', 3, 6], ['Bänderdehnung', 2, 5], ['Knöchelverletzung', 4, 8], ['Bänderriss', 7, 12], ['Kreuzbandriss', 18, 30]];
const INJ_W = [30, 28, 16, 12, 8, 5, 1.5];
