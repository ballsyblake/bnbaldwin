// Everything about the current playthrough lives in one `game` object, which is saved to the
// browser's localStorage. This file also holds the rules that read or change it:
// party size, food, wages, prices, relations between realms and the daily tick.

import { clamp, randInt, rand, pick } from './core.js';
import { sfx } from './audio.js';
import { TROOPS, GOODS, SETTLEMENTS, FACTIONS, KINGDOMS, LORDS, SKILLS, RACES, YEAR_DAYS, RULES, WORLD_SCALE, MAP_K } from './data.js';
import { applyLords, newLordState, newHero, dynastyTick } from './dynasty.js';
import { newStory } from './story.js';
import { ensureDiplomacy, diplomacyTick, atWar } from './diplomacy.js';
import { applyOwners, townGarrison, siegeTick, holdingsRent, garrisonWages, heldSites, peopleOf, originalFaction, realmFalls } from './sieges.js';

// Three campaigns can be kept at once. The first slot keeps the key older versions used.
const SLOT_KEYS = ['gunther-save-v2', 'gunther-save-v2-b', 'gunther-save-v2-c'];
const SLOT_KEY = 'gunther-slot';
let slot = 0;
try { slot = Math.min(SLOT_KEYS.length - 1, Math.max(0, parseInt(localStorage.getItem(SLOT_KEY), 10) || 0)); } catch (e) { /* storage blocked */ }
const OLD_SAVE_KEY = 'gunther-save-v1';

export const game = {};

export function newGame(migrate) {
  for (const k in game) delete game[k];
  Object.assign(game, {
    version: 2,
    day: 1, dayTime: 0,
    blades: [], gold: 120, health: 100, maxHealth: 100, bowLevel: 1, armourLevel: 1, swordLevel: 1, weapon: 'bow',
    renown: 0, morale: 70,
    troops: { recruit: { n: 4, wounded: 0, xp: 0 }, bowman: { n: 2, wounded: 0, xp: 0 } },
    goods: { grain: 6 },
    relations: { vale: 0, march: 0, free: 5, elves: 0, dwarves: 0, horde: -5 },
    sites: {},
    parties: [],
    player: { x: 1640 * WORLD_SCALE, y: 1500 * WORLD_SCALE }, worldScale: WORLD_SCALE,
    quests: [],
    stats: { won: 0, lost: 0, orcsSlain: 0, campsBurned: 0 },
    hordeBroken: false,
    seenIntro: false,
    nextId: 1
  });
  for (const s of SETTLEMENTS) game.sites[s.id] = newSite(s);
  ensureFields();
  // Carry over gold and gear from the old one-camp version of the game.
  if (migrate) try {
    const old = JSON.parse(localStorage.getItem(OLD_SAVE_KEY));
    if (old && typeof old.gold === 'number') {
      game.gold += Math.min(old.gold, 500);
      game.bowLevel = old.bowLevel || 1;
      game.armourLevel = old.armourLevel || 1;
      game.maxHealth = old.maxHealth || 100;
      game.health = game.maxHealth;
      localStorage.removeItem(OLD_SAVE_KEY);
    }
  } catch (e) { /* ignore */ }
}

function newSite(s) { return { recruits: s.kind === 'town' ? 4 : 6, glut: {}, raided: 0, burned: 0, garrison: campGarrison(s) || (s.kind === 'town' ? townGarrison(originalFaction(s)) : null) }; }

export function campGarrison(s) {
  if (s.kind === 'camp') return { grunt: 10, brute: 3, shaman: 2 };
  if (s.kind === 'stronghold') return { grunt: 26, brute: 12, shaman: 7, warlord: 1 };
  return null;
}

let warned = false;
export function save() {
  try { localStorage.setItem(SLOT_KEYS[slot], JSON.stringify(game)); warned = false; }
  catch (e) { if (!warned) { warned = true; note('This browser is not saving your game. Export it from the Saves screen.', '#ff6a5a'); } }
}
function readSlot(i) {
  try { const d = JSON.parse(localStorage.getItem(SLOT_KEYS[i])); return d && d.version === 2 ? d : null; } catch (e) { return null; }
}
export function hasSave() { return !!readSlot(slot); }
export function currentSlot() { return slot; }
export function useSlot(i) { slot = i; try { localStorage.setItem(SLOT_KEY, String(i)); } catch (e) { /* storage blocked */ } }
// What is in each slot, for the Saves screen: null if empty.
export function slots() {
  return SLOT_KEYS.map((k, i) => {
    const d = readSlot(i);
    return d && { name: (d.hero && d.hero.name) || 'Gunther', day: d.day, gold: d.gold, renown: d.renown, crowned: !!d.reign };
  });
}
export function deleteSlot(i) { try { localStorage.removeItem(SLOT_KEYS[i]); } catch (e) { /* storage blocked */ } }
export function exportSlot(i) { const d = readSlot(i); return d && JSON.stringify({ game: 'gunther', save: d }); }
// Puts an exported save into slot i. Throws with a readable message if the file is no good.
export function importSlot(i, textIn) {
  let d;
  try { d = JSON.parse(textIn); } catch (e) { throw new Error('That file is not a Gunther save.'); }
  d = d && d.game === 'gunther' ? d.save : null;
  const obj = v => v && typeof v === 'object' && !Array.isArray(v);
  if (!d || d.version !== 2 || typeof d.day !== 'number' || typeof d.gold !== 'number' || !obj(d.player) || !obj(d.troops) || !obj(d.sites) || !obj(d.relations) || !obj(d.goods) || !Array.isArray(d.parties) || !Array.isArray(d.quests))
    throw new Error('That file is not a Gunther save.');
  // Names from a save end up in menus as HTML, and the file may have come from anyone.
  const clean = v => typeof v === 'string' ? v.replace(/[<>"&]/g, '') : Array.isArray(v) ? v.map(clean) : obj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [clean(k), clean(x)])) : v;
  try { localStorage.setItem(SLOT_KEYS[i], JSON.stringify(clean(d))); } catch (e) { throw new Error('This browser would not store the save.'); }
}
export function loadSave() {
  try {
    const d = readSlot(slot);
    if (d) { for (const k in game) delete game[k]; Object.assign(game, d); ensureFields(); return true; }
  } catch (e) { /* ignore */ }
  return false;
}

// Fills in anything a save from an older build doesn't have yet.
function ensureFields() {
  // The island grew: move a save made on the smaller one to the same places on the bigger one.
  const f = WORLD_SCALE / (game.worldScale || 1);
  if (f !== 1) {
    const grow = o => { if (o) for (const k of ['x', 'y', 'tx', 'ty']) if (typeof o[k] === 'number') o[k] *= f; };
    grow(game.player);
    for (const p of game.parties || []) { grow(p); grow(p.anchor); }
    game.worldScale = WORLD_SCALE;
  }
  if (!game.skills) game.skills = {};
  for (const k in SKILLS) if (game.skills[k] === undefined) game.skills[k] = 0;
  if (!game.swordLevel) game.swordLevel = 1;
  if (!game.blades) game.blades = [];
  if (!game.weapon) game.weapon = 'bow';
  if (!game.prisoners) game.prisoners = {};
  if (!game.lordCaptives) game.lordCaptives = [];
  if (!game.chronicle) game.chronicle = [];
  if (game.contract === undefined) game.contract = null;
  for (const k of KINGDOMS) if (!(k in game.relations)) game.relations[k] = 0;
  for (const s of SETTLEMENTS) if (!game.sites[s.id]) game.sites[s.id] = newSite(s);
  // Realms that have fallen, those that swore to Gunther, and his reign once he is crowned (reign.js).
  if (!game.fallen) game.fallen = {};
  if (!game.sworn) game.sworn = {};
  if (game.reign === undefined) game.reign = null;
  // War, peace and alliances between each pair of realms.
  ensureDiplomacy();
  // Saves from before the orc clans became a realm: their camps were raider nests that could be
  // burned. Now they are ordinary villages of the clans, and Skullrock a walled town.
  if (!game.clansRealm) {
    game.clansRealm = true;
    game.parties = game.parties.filter(p => p.kind !== 'warband' || p.story);
    for (const s of SETTLEMENTS) if (originalFaction(s) === 'horde') {
      const st = game.sites[s.id];
      st.burned = 0; st.raided = 0; st.recruits = st.recruits || 4;
      if (st.owner === undefined || st.owner === 'horde') st.owner = null;
      st.garrison = s.kind === 'town' ? townGarrison('horde') : null;
    }
    delete game.hordeBroken;
  }
  // Older saves let a realm without a single town carry on.
  const holds = k => SETTLEMENTS.some(s => s.kind === 'town' && ((game.sites[s.id].owner) || originalFaction(s)) === k);
  const landless = KINGDOMS.filter(k => !game.fallen[k] && !holds(k));
  if (!game.lords) game.lords = {};
  for (const l of LORDS) {
    if (!game.lords[l.id]) game.lords[l.id] = newLordState(l);
    if (game.lords[l.id].born === undefined) game.lords[l.id].born = 1 - (l.age || 40) * YEAR_DAYS;
  }
  // Ageing, death and heirs.
  if (!game.hero) game.hero = newHero();
  if (game.spouse === undefined) game.spouse = null;
  if (!game.children) game.children = [];
  if (!game.dynasty) game.dynasty = [];
  if (game.battleDeath === undefined) game.battleDeath = true;
  if (!RULES.difficulty[game.difficulty]) game.difficulty = 'normal';
  // The story. A save that is already well under way is offered it straight away.
  if (!game.story) game.story = newStory();
  applyLords();
  // Town ownership and sieges. Older saves kept the vassal's village on the contract.
  for (const s of SETTLEMENTS) if (s.kind === 'town' && !game.sites[s.id].garrison) game.sites[s.id].garrison = townGarrison(game.sites[s.id].owner || originalFaction(s));
  if (game.contract && game.contract.fief) { game.sites[game.contract.fief].holder = 'player'; delete game.contract.fief; }
  applyOwners();
  for (const k of landless) { const seat = SETTLEMENTS.find(s => s.kind === 'town' && originalFaction(s) === k); realmFalls(k, seat ? seat.faction : 'free', seat && game.sites[seat.id].holder); }
}

// ---------------------------------------------------------------- chronicle
// Notable things that happen on the island, by anyone. Shown on the party screen and in rumours.
export function chronicle(text) {
  game.chronicle.push({ day: game.day, text });
  if (game.chronicle.length > 30) game.chronicle.shift();
}

// ---------------------------------------------------------------- skills
// Each skill has hidden practice points; the level is worked out from them, so doing more
// of something makes you better at it. Level 1 needs 20 points, level 2 needs 80, level 3 180...
export function skill(k) { return Math.min(10, Math.floor(Math.sqrt((game.skills[k] || 0) / 20))); }
export function trainSkill(k, amount) {
  const before = skill(k);
  game.skills[k] = (game.skills[k] || 0) + amount;
  if (skill(k) > before) note('Your ' + SKILLS[k].name + ' improved to ' + skill(k) + '!', '#ffe08a');
}
export function skillProgress(k) {
  const lv = skill(k), now = game.skills[k] || 0, lo = 20 * lv * lv, hi = 20 * (lv + 1) * (lv + 1);
  return lv >= 10 ? 1 : (now - lo) / (hi - lo);
}

// ---------------------------------------------------------------- lords
export function lord(id) { return LORDS.find(l => l.id === id); }
export function lordState(id) { return game.lords[id]; }
// A lord remembers what you did, and their opinion of you shifts with it.
export function remember(id, text, opinion) {
  const st = game.lords[id];
  st.memories.push({ day: game.day, text });
  if (st.memories.length > 6) st.memories.shift();
  st.opinion = clamp(st.opinion + (opinion || 0), -100, 100);
}
export function hasTrait(id, t) { return lord(id).traits.includes(t); }

// ---------------------------------------------------------------- prisoners
export function prisonerCount() { let n = 0; for (const t in game.prisoners) n += game.prisoners[t]; return n + game.lordCaptives.length; }
export function prisonerLimit() { return 6 + Math.floor(troopCount() / 2) + skill('leadership') * 2; }
export function ransomPrice(type) { return Math.round(TROOPS[type].power * RULES.ransomPerPower); }
export function lordRansom(id) { return lord(id).ruler ? 900 : 450; }

// ---------------------------------------------------------------- contracts
// Working for a kingdom: first as a paid mercenary, later as a sworn vassal with a village of your own.
export function contractPay() {
  const c = game.contract;
  if (!c) return 0;
  return c.kind === 'merc' ? 6 + Math.floor(game.renown / 8) : 0;
}
export function fiefRent() { return holdingsRent(); }
export function employer() { return game.contract ? game.contract.faction : null; }

// ---------------------------------------------------------------- messages
// A short feed of recent events shown on the map.
export const log = [];
export function note(msg, colour) {
  log.push({ msg, colour: colour || '#fff', age: 0 });
  if (log.length > 5) log.shift();
  // Bad news rings a bell, good news a chime.
  if (colour === '#ff6a5a') sfx('alarm'); else if (colour === '#ffe08a') sfx('good');
}

// ---------------------------------------------------------------- the party
export function site(id) { return SETTLEMENTS.find(s => s.id === id); }

export function troopCount(fitOnly) {
  let n = 0;
  for (const t in game.troops) n += game.troops[t].n - (fitOnly ? game.troops[t].wounded : 0);
  return n;
}
export function partyLimit() { return Math.min(12 + Math.floor(game.renown / 8) + skill('leadership') * 2, 90); }
export function addTroops(type, n) {
  if (!game.troops[type]) game.troops[type] = { n: 0, wounded: 0, xp: 0 };
  game.troops[type].n += n;
}
export function removeTroops(type, n, wounded) {
  const st = game.troops[type];
  if (!st) return;
  st.n = Math.max(0, st.n - n);
  st.wounded = Math.min(st.wounded + (wounded || 0), st.n);
  if (st.n === 0) delete game.troops[type];
}
export function guntherPower() { return 5 + Math.max(game.bowLevel * 1.5, (game.swordLevel || 1) * 1.5) + game.armourLevel; }
export function strength(troops) {
  let s = 0;
  for (const t in troops) s += TROOPS[t].power * troops[t];
  return s;
}
export function playerFit() {
  const out = {};
  for (const t in game.troops) { const n = game.troops[t].n - game.troops[t].wounded; if (n > 0) out[t] = n; }
  return out;
}
export function playerStrength() { return strength(playerFit()) + (game.health > 0 ? guntherPower() : 0); }
export function wages() {
  let w = 0;
  for (const t in game.troops) w += (TROOPS[t].wage || 0) * game.troops[t].n;
  return Math.round((w + garrisonWages()) * RULES.wageScale * hardness().wage);
}
// How hard this campaign is: numbers that scale what hurts (rules.json, difficulty).
export function hardness() { return RULES.difficulty[game.difficulty] || RULES.difficulty.normal; }
export function foodStock() { let n = 0; for (const g in game.goods) if (GOODS[g].food) n += game.goods[g]; return n; }
export function foodPerDay() { return Math.ceil((troopCount() + 1 + prisonerCount()) / 6); }
export function cargo() { let n = 0; for (const g in game.goods) n += game.goods[g]; return n; }
export function cargoLimit() { return 30 + troopCount() * 3; }
// Bigger parties are slower, like a real army on the march.
export function partySpeed() { return 170 * MAP_K * (1 - Math.min(0.42, troopCount() * 0.006 + prisonerCount() * 0.004)) * (game.morale < 30 ? 0.85 : 1); }

// "3 Spearmen", "1 Bowman", "2 Orc grunts".
export function troopName(type, n) {
  const name = TROOPS[type].name;
  if (n === 1 || type === 'warlord') return name;
  return name.endsWith('man') && !name.endsWith('shaman') ? name.slice(0, -3) + 'men' : name + 's';
}

// ---------------------------------------------------------------- realms
export { atWar, allied, enemiesOf, alliesOf, anyWar, warsText } from './diplomacy.js';
export function realmName(k) { return FACTIONS[k].short.replace(/^the /, 'the '); }
// What people a faction's volunteers are.
export function raceOfSite(s) { return peopleOf(s); }
export function recruitType(s) { return RACES[raceOfSite(s)].recruit; }

export function hostile(a, b) {
  // A realm that swore to Gunther has the friends and enemies he has.
  if (game.sworn[a]) a = 'player';
  if (game.sworn[b]) b = 'player';
  if (a === b) return false;
  if (a === 'outlaws' || b === 'outlaws') return true;
  if (a === 'vessen' || b === 'vessen') return a !== 'compact' && b !== 'compact';
  // The Ashen Compact works in secret: only Gunther crosses swords with it.
  if (a === 'compact' || b === 'compact') return a === 'player' || b === 'player';
  if (a === 'player' || b === 'player') {
    const other = a === 'player' ? b : a;
    if ((game.relations[other] || 0) <= -20) return true;
    // Sworn to one kingdom while it is at war with the other: its enemies are yours.
    const boss = employer();
    return !!(boss && boss !== other && KINGDOMS.includes(other) && atWar(boss, other));
  }
  if (a === 'free' || b === 'free') return false;
  return atWar(a, b);
}
export function changeRelation(f, d) {
  if (!(f in game.relations) || !d) return;
  const before = game.relations[f];
  game.relations[f] = clamp(before + d, -100, 100);
  note('Relation with ' + FACTIONS[f].short + (d > 0 ? ' improved' : ' worsened') + ' (' + (d > 0 ? '+' : '') + d + ')', d > 0 ? '#9fd99a' : '#ff9a8a');
  if (game.sworn[f]) return;       // a sworn realm grumbles, but does not go to war
  if (before > -20 && game.relations[f] <= -20) note(FACTIONS[f].name + ' now treats you as an enemy!', '#ff6a5a');
  if (before <= -20 && game.relations[f] > -20) note(FACTIONS[f].name + ' no longer counts you an enemy.', '#9fd99a');
}
export function relationWord(v) {
  if (v <= -20) return 'Hostile';
  if (v < 0) return 'Wary';
  if (v < 15) return 'Neutral';
  if (v < 40) return 'Friendly';
  return 'Honoured';
}

// ---------------------------------------------------------------- market
export function price(siteId, good) {
  const s = site(siteId), st = game.sites[siteId], g = GOODS[good];
  let m = 1;
  if (s.makes && s.makes.includes(good)) m = st.raided > 0 ? 1.3 : 0.6;
  else if (s.wants && s.wants.includes(good)) m = 1.55;
  return g.base * m * (1 + (st.glut[good] || 0));
}
export function buyPrice(siteId, good) { return Math.max(1, Math.round(price(siteId, good) * (1.08 - skill('trade') * 0.02))); }
export function sellPrice(siteId, good) { return Math.max(1, Math.round(price(siteId, good) * (0.92 + skill('trade') * 0.02))); }
// Buying makes things dearer and selling makes them cheaper, so one trade route can't be milked forever.
export function nudgePrice(siteId, good, dir) {
  const st = game.sites[siteId];
  st.glut[good] = clamp((st.glut[good] || 0) + dir * 0.045, -0.55, 1.2);
}

// ---------------------------------------------------------------- one day passes
export function dailyTick() {
  game.day++;
  const msgs = [];
  // Food.
  let need = foodPerDay();
  for (const g of ['fish', 'grain']) {
    const eat = Math.min(need, game.goods[g] || 0);
    if (eat) { game.goods[g] -= eat; need -= eat; if (!game.goods[g]) delete game.goods[g]; }
  }
  if (need > 0) { game.morale = clamp(game.morale - 12, 0, 100); msgs.push(['Your men have no food! Morale falls.', '#ff9a8a']); }
  else game.morale = clamp(game.morale + (72 + skill('leadership') * 2 - game.morale) * 0.12, 0, 100);
  // Healing. Every man patched up is practice for Gunther's Medicine.
  for (const t in game.troops) {
    const st = game.troops[t];
    if (!st.wounded) continue;
    const healed = Math.min(st.wounded, Math.max(1, Math.ceil(st.wounded * (0.3 + skill('medicine') * 0.03))));
    st.wounded -= healed;
    trainSkill('medicine', healed * 2);
  }
  // Prisoners eat, and a few slip their ropes.
  for (const t in game.prisoners) {
    if (Math.random() < 0.06) { game.prisoners[t]--; msgs.push(['A prisoner escaped in the night.', '#ffd27a']); }
    if (game.prisoners[t] <= 0) delete game.prisoners[t];
  }
  // Pay from your employer, and rent from your village.
  const pay = contractPay() + fiefRent();
  if (pay) game.gold += pay;
  if (game.day % 3 === 0) for (const h of heldSites()) if (game.sites[h.id].raided) msgs.push([h.name + ' lies raided and pays no rent.', '#ff9a8a']);
  if (game.contract && (game.relations[game.contract.faction] || 0) < -5) {
    msgs.push([FACTIONS[game.contract.faction].name + ' has dismissed you from its service.', '#ff9a8a']);
    chronicle(FACTIONS[game.contract.faction].short + ' cast Gunther out of its service.');
    game.contract = null;
  }
  // Lords who were beaten or captured come back with fresh troops.
  for (const id in game.lords) {
    const st = game.lords[id];
    if (st.status === 'routed' && game.day >= st.back) st.status = 'free';
    if (st.status.startsWith('held-') && game.day >= st.back) {
      st.status = 'free';
      chronicle(lord(id).name + ' was ransomed and returned home.');
    }
  }
  game.health = Math.min(game.maxHealth, game.health + game.maxHealth * 0.15);
  // Wages, once a week.
  if (game.day % 7 === 0) {
    const w = wages();
    if (game.gold >= w) { game.gold -= w; if (w) msgs.push(['You paid your men ' + w + ' gold in wages.', '#ffd27a']); }
    else { game.gold = 0; game.morale = clamp(game.morale - 25, 0, 100); msgs.push(['You could not pay full wages. The men grumble.', '#ff9a8a']); }
  }
  // Low morale: deserters slip away in the night.
  if (game.morale < 25 && troopCount() > 0) {
    const types = Object.keys(game.troops);
    const t = pick(types), n = Math.min(game.troops[t].n, randInt(1, 2));
    removeTroops(t, n);
    msgs.push([n + ' ' + troopName(t, n) + ' deserted in the night.', '#ff9a8a']);
  }
  // Settlements recover.
  for (const s of SETTLEMENTS) {
    const st = game.sites[s.id];
    for (const g in st.glut) { st.glut[g] *= 0.85; if (Math.abs(st.glut[g]) < 0.01) delete st.glut[g]; }
    if (st.raided > 0) st.raided--;
    if ((s.kind === 'town' || s.kind === 'village') && game.day % 3 === 0 && st.raided === 0) st.recruits = Math.min(st.recruits + randInt(1, 2), s.kind === 'town' ? 6 : 8);
    if (st.burned > 0 && !game.hordeBroken) { st.burned--; if (st.burned === 0) { st.garrison = campGarrison(s); msgs.push(['The orcs have rebuilt ' + s.name + '.', '#ff9a8a']); } }
    if (st.garrison && st.burned === 0 && s.kind === 'camp' && game.day % 4 === 0) st.garrison.grunt = Math.min(st.garrison.grunt + 2, 10 + Math.floor(game.day / 6));
  }
  // Garrisons, and lords storming the towns they besiege.
  siegeTick();
  // War, peace, alliances and betrayals between the realms.
  diplomacyTick();
  // Birthdays, old age and heirs. Gunther dying is handled by the map, which shows the succession.
  if (dynastyTick() === 'hero' && !game.pendingDeath) game.pendingDeath = 'died of old age';
  // Quests that ran out of time.
  for (const q of game.quests) {
    if (!q.done && game.day > q.deadline) { q.failed = true; for (const p of game.parties) if (p.id === q.party) p.quest = false; msgs.push(['Quest failed: ' + q.title, '#ff9a8a']); changeRelation(site(q.giver).faction, -4); }
  }
  game.quests = game.quests.filter(q => !q.failed);
  msgs.forEach(m => note(m[0], m[1]));
  save();
  return msgs.some(m => m[1] === '#ff9a8a');   // true if something bad happened
}

// Rough loot for beating a party.
export function lootFor(troops, kind) {
  const s = strength(troops);
  return Math.round(s * rand(RULES.lootPerPower[0], RULES.lootPerPower[1]) + (kind === 'caravan' ? rand(60, 120) : 0));
}

export { KINGDOMS };

// What the smith charges for the next level of a piece of kit, and how well known Gunther must be
// before the smith will make it. Prices climb steeply, so the best gear is a long campaign's work.
export function smithCost(kind, level) { return RULES.smithBase[kind] * level * (level + 1); }
// Past what a town smith can make, bows are elf work (for their timber) and armour is dwarf work
// (for iron), and only for a captain they think well of. Returns what the next level asks for.
export function craftNeeds(kind, level) {
  const over = level - RULES.smithLocalMax + 1;
  return { good: kind === 'bow' ? 'timber' : 'iron', amount: level, faction: kind === 'bow' ? 'elves' : 'dwarves', relation: over * RULES.craftRelationPerLevel, gold: Math.round(smithCost(kind, level) / 2) };
}
