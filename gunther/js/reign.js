// The endgame. Once every town on Aldmoor is Gunther's, he is crowned, and a fleet from overseas
// is a year away. The year is a run of councils: each is a hard choice between defence, gold and
// the realms' goodwill, and most of them put a promise made to a realm to the test. Then the fleet
// lands, and how the island was ruled decides how strong the enemy is and who turns up to help.
//
// The words, choices and numbers live in data/reign.json. The state is game.reign:
//   phase: 'rule' (councils), 'war' (the fleet has landed), 'done' (won, and the game goes on)
// and game.sworn[k] = { day, promise } for each realm that has knelt.

import { showPanel, hidePanel, clamp, esc, setScene } from './core.js';
import { REIGN, KINGDOMS, FACTIONS, RACES, SETTLEMENTS, TROOPS, LORDS, WORLD_SCALE, raceOf } from './data.js';
import { game, note, chronicle, site, addTroops, save, playerStrength, lordState, strength, hardness } from './state.js';
import { talk } from './dialogue.js';
import { tile, stat, icon } from './icons.js';
import { spawnParty, mapScene, mapMusic } from './world.js';
import { applyOwners, isHeld, originalFaction, boundVillages, townGarrison, realmFalls } from './sieges.js';
import { titleScene } from './menus.js';
import { sfx, music } from './audio.js';

const TOWNS = SETTLEMENTS.filter(s => s.kind === 'town');
const seatOf = k => TOWNS.find(s => originalFaction(s) === k);
const signed = n => (n > 0 ? '+' : '') + n.toLocaleString('en-AU');
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const realm = k => cap(FACTIONS[k].short);

export function crownTitle() { return game.hero.sex === 'f' ? 'Queen' : 'King'; }
export function loyalty() { return Math.round(KINGDOMS.reduce((t, k) => t + (game.relations[k] || 0), 0) / KINGDOMS.length); }

// ---------------------------------------------------------------- the road to the crown
// Every realm's town is Gunther's, or belongs to the ruler he is a sworn vassal of. Fairmeet is a
// free city: it opens its gates once there is nobody else left to choose.
function united() {
  const liege = game.contract && game.contract.kind === 'vassal' ? game.contract.faction : null;
  const seats = TOWNS.filter(s => KINGDOMS.includes(originalFaction(s)));
  if (!seats.every(s => s.faction === 'player' || s.faction === liege)) return null;
  return seats.every(s => s.faction === 'player') ? 'own' : 'liege';
}
export function unitedCount() {
  const liege = game.contract && game.contract.kind === 'vassal' ? game.contract.faction : null;
  const seats = TOWNS.filter(s => KINGDOMS.includes(originalFaction(s)));
  return { n: seats.filter(s => s.faction === 'player' || s.faction === liege).length, of: seats.length };
}

// Called from the map a few times a second, when nothing else is on screen.
export function reignTick() {
  const r = game.reign;
  if (!r) {
    for (const k of KINGDOMS) {
      const seat = seatOf(k);
      if (game.fallen[k] && !game.sworn[k] && seat && seat.faction === 'player') return kneel(k, () => { save(); hidePanel(); });
    }
    const how = united();
    if (how) crown(how);
    return;
  }
  if (r.phase === 'rule') {
    const c = REIGN.councils[r.council];
    if (c && game.day >= r.start + c.day) return council(c);
    if (game.day >= r.landDay) return landing();
  } else if (r.phase === 'war') {
    if (r.won) return victory();
    const hosts = game.parties.filter(p => p.kind === 'invader');
    if (!r.mainLanded && (hosts.length <= 1 || game.day >= r.warDay + 10)) return mainLanding();
    if (!r.lostShown && !TOWNS.some(isHeld)) return overrun();
  }
}

// ---------------------------------------------------------------- oaths
// The people of a fallen realm kneel, and ask for one promise. Making it wins them over now, and
// will be remembered when a council makes it expensive to keep.
function kneel(k, done) {
  const K = REIGN.kneel[k] || { lines: [realm(k) + ' lays down its arms.'], promise: '' };
  talk('An oath from ' + FACTIONS[k].short, K.lines, {
    choices: K.promise ? ['Promise: ' + K.promise, 'No promises'] : ['Rise'],
    pick: i => {
      const promise = !!K.promise && i === 0;
      swear(k, promise);
      note(realm(k) + ' swore to you.', '#9fd99a');
      done();
    }
  });
}
function swear(k, promise) {
  game.sworn[k] = { day: game.day, promise };
  if (!game.fallen[k]) game.fallen[k] = { day: game.day, to: 'player' };
  game.relations[k] = promise ? Math.max(25, game.relations[k]) : clamp(game.relations[k], 0, 10);
  // Old grudges end with the oath, and captives go home.
  for (const l of LORDS) if (l.faction === k) {
    const st = lordState(l.id);
    st.opinion = Math.max(st.opinion, promise ? 10 : -10);
    if (st.status !== 'free') { st.status = 'routed'; st.back = game.day + 2; }
    game.lordCaptives = game.lordCaptives.filter(id => id !== l.id);
  }
  chronicle(realm(k) + ' swore to Gunther' + (promise ? ', who gave his word: ' + REIGN.kneel[k].promise.toLowerCase() + '.' : '.'));
}

function crown(how) {
  const C = REIGN.crown;
  music('crown');
  const oaths = KINGDOMS.filter(k => !game.sworn[k]);
  const next = () => {
    const k = oaths.shift();
    if (k) return kneel(k, next);
    talk('The crown of Aldmoor', C.after, { done: startReign, label: 'To the council' });
  };
  talk('The crown of Aldmoor', C[how], { done: next });
}

function startReign() {
  for (const k of KINGDOMS) { if (!game.sworn[k]) swear(k, false); }
  game.contract = null;
  for (const s of SETTLEMENTS) { const st = game.sites[s.id]; st.owner = 'player'; st.holder = 'player'; }
  applyOwners();
  for (const key in game.wars) { game.wars[key].on = false; game.wars[key].ally = false; }
  for (const p of game.parties) if (p.mode === 'siege' || p.mode === 'besiege') { p.mode = 'idle'; p.siege = null; }
  game.reign = { phase: 'rule', start: game.day, landDay: game.day + REIGN.yearDays, council: 0, defence: REIGN.startDefence, tax: REIGN.tax,
    foe: 1, flags: {}, picks: {}, kept: [], broken: [], lost: 0 };
  chronicle(game.hero.name + ' was crowned ' + crownTitle() + ' of Aldmoor.');
  save();
  council(REIGN.councils[0]);
}

// ---------------------------------------------------------------- councils
function council(c) {
  talk(c.title, c.lines, { label: 'Decide', done: () => decide(c) });
}
// What a choice does, in symbols and numbers.
function chips(o) {
  const out = [], word = (t, cls) => out.push('<span class="st"><b class="' + (cls || '') + '">' + t + '</b></span>');
  if (o.gold) out.push(stat('gold', signed(o.gold), 'Gold', o.gold < 0 ? (game.gold < -o.gold ? 'bad' : 'gold') : 'good'));
  if (o.tax) out.push(stat('gold', '+' + o.tax + '/day', 'Taxes', 'gold'));
  if (o.defence) out.push(stat('shield', signed(o.defence), 'Defence', o.defence > 0 ? 'good' : 'bad'));
  if (o.all) out.push(stat('morale', signed(o.all) + ' all', 'Loyalty of every realm', o.all > 0 ? 'good' : 'bad'));
  for (const k in o.rel || {}) word(realm(k).replace(/^The /, '') + ' ' + signed(o.rel[k]), o.rel[k] > 0 ? 'good' : 'bad');
  if (o.foe) word('Enemy -' + Math.round((1 - o.foe) * 100) + '%', 'good');
  if (o.cede) word('Lose ' + site(o.cede).name, 'bad');
  if (o.burn) word(o.burn.length + ' villages burned', 'bad');
  if (o.delay) out.push(stat('days', '+' + o.delay, 'More days before the landing', 'good'));
  if (o.flag) word(REIGN.flags[o.flag], 'good');
  if (o.breaks && promised(o.breaks)) word('Breaks your word to ' + FACTIONS[o.breaks].short, 'bad');
  if (o.keeps && promised(o.keeps)) word('Keeps your word', 'good');
  return out.join('');
}
function promised(k) { return !!(game.sworn[k] && game.sworn[k].promise) && !game.reign.broken.includes(k); }

function decide(c) {
  const r = game.reign;
  showPanel('<h2>' + esc(c.title) + '</h2><div class="strip">' + stat('gold', game.gold.toLocaleString('en-AU'), 'Gold', 'gold') + stat('shield', r.defence, 'Defence') +
    stat('morale', loyalty(), 'Average loyalty') + stat('days', Math.max(0, r.landDay - game.day), 'Days until the fleet lands', 'bad') + '</div>' +
    c.options.map((o, i) => '<button class="choice" data-act="pick" data-arg="' + i + '"' + (o.gold < 0 && game.gold < -o.gold ? ' disabled' : '') + '><span>' + esc(o.label) + '</span><span class="fx">' + chips(o) + '</span></button>').join(''), {
    pick: i => { if (REIGN.councils[game.reign.council] === c) apply(c, +i); }
  });
}
function apply(c, i) {
  const r = game.reign, o = c.options[i], rel = (k, d) => { game.relations[k] = clamp((game.relations[k] || 0) + d, -100, 100); };
  if (o.gold) game.gold += o.gold;
  if (o.tax) r.tax = o.tax;
  if (o.defence) r.defence = clamp(r.defence + o.defence, 0, 100);
  if (o.all) for (const k of KINGDOMS) rel(k, o.all);
  for (const k in o.rel || {}) rel(k, o.rel[k]);
  if (o.foe) r.foe *= o.foe;
  if (o.delay) r.landDay += o.delay;
  if (o.flag) r.flags[o.flag] = true;
  if (o.breaks && promised(o.breaks)) { r.broken.push(o.breaks); rel(o.breaks, -25); chronicle('The crown broke its word to ' + FACTIONS[o.breaks].short + '.'); }
  if (o.keeps && promised(o.keeps) && !r.kept.includes(o.keeps)) { r.kept.push(o.keeps); rel(o.keeps, 10); }
  for (const id of o.burn || []) if (game.sites[id]) { game.sites[id].raided = 20; game.sites[id].recruits = 0; }
  if (o.cede) cede(site(o.cede));
  if (o.gold) sfx('coin');
  r.picks[c.id] = i;
  r.council++;
  mapMusic();
  chronicle('Council: ' + o.label.toLowerCase() + '.');
  save();
  hidePanel();
}
// Handing a realm's lands to the Dominion: its people never forgive it.
function cede(s) {
  const k = originalFaction(s);
  for (const v of [s].concat(boundVillages(s))) Object.assign(game.sites[v.id], { owner: 'vessen', holder: null });
  game.sites[s.id].garrison = townGarrison('vessen');
  delete game.sworn[k];
  game.relations[k] = -80;
  realmFalls(k, 'vessen');
}

// ---------------------------------------------------------------- the invasion
function host(share, extra) {
  const r = game.reign, H = REIGN.hostPower;
  const power = clamp(r.might * share, H.min, H.max) * (1.3 - r.defence * 0.005) * r.foe * hardness().host * (extra || 1);
  const troops = {};
  for (const t in REIGN.army) { const n = Math.round(power * REIGN.army[t] / TROOPS[t].power); if (n) troops[t] = n; }
  return troops;
}
function land(L, troops, main) {
  spawnParty('vessen', 'invader', L.name, troops, L.x * WORLD_SCALE, L.y * WORLD_SCALE,
    { story: 'reign', main: !!main, mode: 'siege', siege: L.target, gold: main ? 600 : 250, desc: L.desc || 'Vessen sailors and marines, come to take the island.' });
}
// What a realm sends when the fleet lands depends on what it thinks of the crown.
function aidFrom(k) {
  if (!game.sworn[k]) return 0;
  const v = game.relations[k];
  return v >= REIGN.aid.loyal ? REIGN.aid.loyalMen : v >= 0 ? REIGN.aid.fairMen : 0;
}
function landing() {
  const r = game.reign;
  sfx('drums');
  talk('The fleet', REIGN.land, { label: 'To arms', done: () => {
    r.phase = 'war'; r.warDay = game.day;
    music('dread');
    r.might = playerStrength();
    for (const L of REIGN.landings) land(L, host(REIGN.hostPower.landing, r.flags.beach ? 0.8 : 1));
    // Every walled town gets the garrison the year's work paid for.
    for (const s of TOWNS) if (isHeld(s)) {
      const g = game.sites[s.id].garrison || (game.sites[s.id].garrison = {}), [foot, bows] = RACES[raceOf(originalFaction(s))].army[1];
      const want = (40 + r.defence * 1.2) * (r.flags.walls ? 1.6 : 1);
      for (let i = 0; strength(g) < want && i < 200; i++) { const t = i % 2 ? bows : foot; g[t] = (g[t] || 0) + 1; }
    }
    let rows = '';
    for (const k of KINGDOMS) {
      const n = aidFrom(k), [foot, bows] = RACES[raceOf(k)].army[2], f = Math.ceil(n * 2 / 3);
      if (n) { addTroops(foot, f); addTroops(bows, n - f); }
      rows += '<div><span>' + realm(k) + '</span><b class="' + (n ? 'good' : 'bad') + '">' + (n ? '+' + n + ' men' : game.sworn[k] ? 'Nobody came' : 'Sold') + '</b></div>';
    }
    chronicle('The Vessen Dominion landed on Aldmoor.');
    save();
    showPanel('<h2>Who answered the call</h2><div class="sg">' + rows + '</div><button data-act="ok" class="primary">March</button>', { ok: () => hidePanel() });
  } });
}
function mainLanding() {
  const r = game.reign;
  r.mainLanded = true;
  sfx('drums');
  land(REIGN.main, host(REIGN.hostPower.main), true);
  chronicle(REIGN.main.name + ' came ashore.');
  save();
  talk(REIGN.main.name, REIGN.mainLand, { done: () => hidePanel() });
}
// Called when Gunther beats a Dominion host in battle.
export function invaderBeaten(p) { if (game.reign && p.main) game.reign.won = true; }

function overrun() {
  game.reign.lostShown = true;
  chronicle('The last free town on Aldmoor fell to the Dominion.');
  save();
  talk('Aldmoor falls', REIGN.lose, { choices: ['Fight on from the hills', 'Let it end here'], pick: i => i ? ending(false) : hidePanel() });
}
function victory() {
  const r = game.reign;
  r.phase = 'done'; r.endDay = game.day;
  game.parties = game.parties.filter(p => p.faction !== 'vessen');
  // Their garrisons sail home, and the towns are free again.
  for (const s of SETTLEMENTS) if (s.faction === 'vessen') Object.assign(game.sites[s.id], { owner: 'player', holder: 'player', garrison: s.kind === 'town' ? {} : null });
  applyOwners();
  game.renown += 100;
  chronicle(game.hero.name + ' broke the Vessen Dominion.');
  save();
  talk('The tide goes out', REIGN.win, { done: () => ending(true) });
}

// ---------------------------------------------------------------- the ending
export function verdict() {
  const r = game.reign, l = loyalty();
  if (r.broken.length >= 2) return l >= 0 ? 'broken' : 'iron';
  if (l < 0) return 'iron';
  return l >= 20 && !r.broken.length ? 'just' : 'steady';
}
export function ending(won) {
  const r = game.reign, v = verdict();
  const said = REIGN.councils.filter(c => r.picks[c.id] !== undefined).map(c => '<li>' + esc(c.options[r.picks[c.id]].end) + '</li>').join('');
  const name = crownTitle() + ' ' + esc(game.hero.first);
  music(won ? 'crown' : 'dread');
  showPanel('<div class="eyebrow">' + (won ? 'Aldmoor stands' : 'Aldmoor has fallen') + '</div><h1 class="end">' + name + (won ? ' ' + REIGN.verdicts[v] : '') + '</h1>' +
    '<p>' + (won ? REIGN.verdictText[v] : 'The Dominion counts forty-one islands now.') + '</p>' +
    '<div class="resgrid">' + tile('days', r.endDay || game.day, 'Days') + tile('slain', game.stats.won, 'Battles won') +
      tile('morale', loyalty(), 'Loyalty', loyalty() < 0 ? 'bad' : 'good') + tile('quest', r.kept.length + ' / ' + (r.kept.length + r.broken.length), 'Promises kept', r.broken.length ? 'bad' : 'good') +
      tile('killed', r.lost, 'Towns lost', r.lost ? 'bad' : '') + tile('crown', game.hero.gen, game.hero.gen === 1 ? 'Generation' : 'Generations', 'gold') + '</div>' +
    '<ul class="left">' + said + '</ul>' +
    '<button data-act="on" class="primary">' + (won ? 'Keep ruling' : 'Fight on after all') + '</button><button data-act="title" class="secondary">Title screen</button>', {
    on: () => setScene(mapScene),
    title: () => { save(); setScene(titleScene); }
  }, true);
}

// ---------------------------------------------------------------- the Crown tab
export function crownHtml() {
  const r = game.reign;
  const row = (a, b, cls) => '<div><span>' + a + '</span><b class="' + (cls || '') + '">' + b + '</b></div>';
  if (!r) {
    const u = unitedCount();
    return '<div class="rhead">' + icon('crown', 'Crown') + '<span class="chip">Realms united<b>' + u.n + ' / ' + u.of + '</b></span></div>';
  }
  const next = REIGN.councils[r.council];
  let html = '<h2>' + crownTitle() + ' of Aldmoor</h2><div class="resgrid">' +
    tile('shield', r.defence, 'Defence', r.defence >= 60 ? 'good' : r.defence < 35 ? 'bad' : '') + tile('gold', '+' + r.tax, 'Tax a day', 'gold') +
    (r.phase === 'rule' ? tile('days', Math.max(0, r.landDay - game.day), 'Days left', 'bad') + (next ? tile('quest', Math.max(0, r.start + next.day - game.day) + 'd', 'Next council') : '')
      : r.phase === 'war' ? tile('slain', game.parties.filter(p => p.kind === 'invader').length, 'Enemy hosts', 'bad') : '') + '</div><h3>Realms</h3><div class="sg">';
  for (const k of KINGDOMS) {
    const v = game.relations[k] || 0;
    html += row(realm(k).replace(/^The /, ''), signed(v), v < 0 ? 'bad' : v >= REIGN.aid.loyal ? 'good' : '');
  }
  html += '</div>';
  if (r.phase === 'rule') html += '<p class="small">' + REIGN.aid.loyal + ' or more: sends its best men. Below 0: sends nobody.</p>';
  const words = KINGDOMS.filter(k => r.kept.includes(k) || r.broken.includes(k) || (game.sworn[k] && game.sworn[k].promise));
  if (words.length) html += '<h3>Your word</h3><div class="sg words">' + words.map(k => row(esc(REIGN.kneel[k].promise), r.broken.includes(k) ? 'Broken' : r.kept.includes(k) ? 'Kept' : 'Given', r.broken.includes(k) ? 'bad' : r.kept.includes(k) ? 'good' : '')).join('') + '</div>';
  if (r.phase === 'done') html += '<button data-act="ending" class="secondary">See the ending again</button>';
  return html;
}
