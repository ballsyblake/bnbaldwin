// Paints every character in code, pixel by pixel, in any team colour. Painting them in code means
// they are original art and recolour for free. (Scenery is painted the same way in scenery.js.)

import { ctx, drawFrame, shadow, snap } from './core.js';

// ---------------------------------------------------------------- colour helpers
function hex(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
function shade(rgb, f) { return rgb.map(v => Math.max(0, Math.min(255, Math.round(v * f)))); }

// ---------------------------------------------------------------- painted characters
// Every character is painted here, pixel by pixel, to sit in the cosy painted world: a big rounded
// head, three tones on everything (lit from the top left, as the scenery is), a soft outline that
// takes the colour of what it wraps instead of flat black, and the team colour on a shield, cloak,
// plume or skirt, so both armies read at a glance.
// Each sheet is one row of 32x32 frames: idle, walk A, walk B, wind-up, strike, dead.
const C = h => hex(h);
const OUTLINE = C('#1a1210'), EYE = C('#1d1a16'), WHITE = C('#f6f1e4'), BLUSH = C('#e0866a');
const WOOD = C('#8a5a30'), WOOD_D = C('#5e3b1e'), WOOD_L = C('#b07a44');
const METAL = C('#c3c9d1'), METAL_D = C('#7e8794'), METAL_L = C('#eef2f6'), STRING = C('#e8e0cc');
const GOLD = C('#e8b84a'), STRAW = C('#e2c062'), STRAW_D = C('#b8933c');
const BOW = C('#7a3040'), BOOT = C('#3a2a1e'), BOOT_L = C('#5e4632'), BELT = C('#2a1d12'), BONE = C('#e8e0cc');
// Each material: body, shadow, light.
const MATERIAL = {
  mail: [C('#a7aeb8'), C('#737b88'), C('#d2d7de')], plate: [C('#c3c9d1'), C('#848d9a'), C('#eef2f6')],
  leather: [C('#7a5232'), C('#523520'), C('#9c6e44')], cloth: [C('#b09a78'), C('#7c6a52'), C('#d2bf98')],
  elf: [C('#5f8a5a'), C('#3f6140'), C('#86b27a')], hide: [C('#86603a'), C('#5a3e24'), C('#a87e50')], red: [C('#9a402e'), C('#68281c'), C('#c05a40')]
};
const LEGS = { human: C('#4a4656'), elf: C('#4a5a44'), dwarf: C('#55402e'), orc: C('#45392c') };
// Body shapes: head position and size, torso, how far the upper body sits down (dwarves are short).
const BODY = {
  human: { hx: 12, hw: 9, tx: 11, tw: 11, oy: 0, skin: C('#eab58a'), skinD: C('#c48d62'), hair: C('#6a3e22') },
  elf: { hx: 12, hw: 8, tx: 12, tw: 9, oy: -1, skin: C('#f4d8ba'), skinD: C('#d6b08c'), hair: C('#ecd282'), ears: true, longHair: true },
  dwarf: { hx: 11, hw: 10, tx: 10, tw: 13, oy: 3, skin: C('#e6a678'), skinD: C('#bd7d52'), hair: C('#b8582a'), beard: true },
  orc: { hx: 11, hw: 10, tx: 10, tw: 12, oy: 0, skin: C('#7fa84a'), skinD: C('#5b7a2e'), hair: C('#2a2018'), tusks: true, topknot: true, paint: C('#b8402e') },
  brute: { hx: 11, hw: 10, tx: 9, tw: 14, oy: 0, skin: C('#6e9a42'), skinD: C('#4f6e2a'), hair: C('#2a2018'), tusks: true, paint: C('#e8e0cc') }
};
const light = (c, f) => c.map(v => Math.min(255, Math.round(v + (255 - v) * f)));

function paintCharacter(look, team, pose, bare) {
  const R = BODY[look.body || 'human'];
  const T = team ? hex(team) : C('#8e3a2a'), TD = shade(T, 0.66), TL = light(T, 0.28);
  const [M, MD, ML] = MATERIAL[look.mat || 'cloth'];
  const HAIR = R.hair, HAIR_L = light(R.hair, 0.3), HAIR_D = shade(R.hair, 0.7);
  const px = new Array(32 * 32).fill(null);
  let oy = 0;
  const rect = (x, y, w, h, c) => {
    y += oy;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < 32 && j < 32) px[j * 32 + i] = c;
  };
  const clear = (x, y) => { y += oy; if (x >= 0 && y >= 0 && x < 32 && y < 32) px[y * 32 + x] = null; };
  const line = (x0, y0, x1, y1, c, w) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1;
    for (let k = 0; k <= n; k++) rect(Math.round(x0 + (x1 - x0) * k / n), Math.round(y0 + (y1 - y0) * k / n), w || 1, 1, c);
  };
  const step = pose === 'walkA' ? 1 : pose === 'walkB' ? -1 : 0;
  const short = R.oy >= 3;
  // Legs and boots: one foot lifts on each walking frame.
  const legTop = short ? 23 : 21, cx = R.tx + Math.floor(R.tw / 2);
  const legC = LEGS[look.legs || (look.body === 'brute' ? 'orc' : look.body) || 'human'] || LEGS.human;
  const leg = (x, up, back) => {
    rect(x, legTop, 3, 27 - legTop - up, back ? shade(legC, 0.8) : legC); rect(x, legTop, 1, 27 - legTop - up, shade(legC, 0.7));
    rect(x - 1, 27 - up, 4, 2, BOOT); rect(x, 27 - up, 2, 1, BOOT_L);
  };
  leg(cx - 4, step === 1 ? 1 : 0, true); leg(cx + 1, step === -1 ? 1 : 0, false);
  oy = R.oy + (step ? 1 : 0);   // the body bobs while walking
  const tx = R.tx, tw = R.tw, hx = R.hx, hw = R.hw;
  // Back side: a quiver, a cloak or a shield in team colours, drawn first so the body overlaps it.
  if (look.quiver) { rect(tx - 1, 8, 3, 9, WOOD_D); rect(tx, 8, 1, 9, WOOD); rect(tx - 1, 6, 1, 2, WHITE); rect(tx + 1, 5, 1, 3, T); }
  if (look.cloak) {
    const ch = look.cloak === 'long' ? 13 : 9;
    rect(tx - 2, 12, 3, ch, TD); rect(tx - 1, 12, 2, ch - 1, T); rect(tx - 1, 12, 1, ch - 2, TL);
    rect(tx - 2, 12 + ch - 1, 1, 1, shade(T, 0.5)); if (step) rect(tx - 3, 13 + ch - 4, 1, 3, TD);
  }
  if (look.shield === 'round') {
    rect(tx - 3, 13, 6, 7, WOOD_D); rect(tx - 4, 14, 8, 5, WOOD_D);
    rect(tx - 3, 14, 6, 5, T); rect(tx - 2, 13, 4, 7, T); rect(tx - 3, 14, 1, 4, TL); rect(tx + 2, 15, 1, 4, TD);
    rect(tx - 1, 15, 2, 3, METAL); rect(tx - 1, 15, 1, 1, METAL_L);
  }
  if (look.shield === 'heater') {
    rect(tx - 3, 12, 6, 7, T); rect(tx - 2, 19, 4, 2, T); rect(tx - 1, 21, 2, 1, T);
    rect(tx - 3, 12, 1, 7, TL); rect(tx + 2, 12, 1, 7, TD); rect(tx - 3, 12, 6, 1, METAL);
    rect(tx - 1, 14, 2, 5, look.charge ? hex(look.charge) : TL); rect(tx - 2, 15, 4, 1, look.charge ? hex(look.charge) : TL);
  }
  if (look.shield === 'tower') {
    rect(tx - 4, 11, 7, 12, METAL_D); rect(tx - 3, 12, 5, 10, T); rect(tx - 3, 12, 1, 10, TL); rect(tx + 1, 12, 1, 10, TD);
    rect(tx - 2, 15, 3, 1, METAL); rect(tx - 2, 19, 3, 1, METAL); rect(tx - 4, 11, 7, 1, METAL);
  }
  // Torso: armour or clothes with a shaded back, a lit chest, a belt with a buckle and a skirt in
  // team colours, its hem a shade darker.
  const tb = short ? 23 : 21;
  rect(tx, 12, tw, tb - 12, M); rect(tx, 12, 2, tb - 12, MD); rect(tx + 2, 12, 1, 5, ML); rect(tx + 2, 12, tw - 3, 1, ML);
  rect(tx, 17, tw, 1, BELT); rect(tx + tw - 4, 17, 2, 1, GOLD);
  const SK = look.skirt === false ? M : T, SKD = look.skirt === false ? MD : TD, SKL = look.skirt === false ? ML : TL;
  rect(tx, 18, tw, tb - 18, SK); rect(tx, 18, 2, tb - 18, SKD); rect(tx + 2, 18, tw - 2, 1, SKL); rect(tx, tb - 1, tw, 1, SKD);
  if (look.skirt !== false) for (let x = tx + 4; x < tx + tw - 1; x += 3) rect(x, 19, 1, tb - 20, SKD);
  if (look.mat === 'mail') for (let y = 13; y < 17; y += 2) for (let x = tx + 3 + (y % 4 ? 1 : 0); x < tx + tw; x += 3) rect(x, y, 1, 1, MD);
  if (look.mat === 'plate') { rect(tx + 3, 13, tw - 5, 1, METAL_L); rect(tx + Math.floor(tw / 2), 14, 1, 3, MD); }
  if (look.mat === 'leather' || look.mat === 'hide') { rect(tx + 4, 13, 1, 4, MD); rect(tx + tw - 3, 14, 1, 1, ML); }
  if (look.mat === 'elf') { rect(tx + 3, 13, 1, 1, ML); rect(tx + 4, 14, 1, 1, ML); rect(tx + 5, 15, 1, 1, ML); rect(tx + tw - 3, 12, 3, 2, C('#3f6140')); rect(tx + tw - 3, 12, 2, 1, C('#86b27a')); }
  if (look.tabard) { const m = tx + Math.floor(tw / 2) - 1; rect(m, 12, 3, 9, T); rect(m, 12, 1, 9, TL); rect(m + 1, 14, 1, 2, GOLD); }
  if (look.pauldron) { rect(tx + tw - 4, 11, 5, 3, M); rect(tx + tw - 4, 11, 4, 1, ML); rect(tx + tw - 4, 13, 5, 1, MD); }
  if (look.body === 'brute') { rect(tx, 12, tw, 2, MATERIAL.red[0]); rect(tx, 12, tw, 1, MATERIAL.red[2]); rect(tx + tw - 4, 10, 5, 3, METAL_D); rect(tx + tw - 4, 10, 4, 1, METAL); }
  if (look.sash) { for (let k = 0; k < 6; k++) rect(tx + 2 + k, 12 + k, 2, 1, T); }
  // Head: big and rounded, lit on the brow, a little colour in the cheek.
  rect(hx, 3, hw, 9, R.skin); rect(hx, 10, hw, 2, R.skinD); rect(hx + 2, 4, 2, 1, light(R.skin, 0.25));
  clear(hx, 3); clear(hx + hw - 1, 3); clear(hx, 11); clear(hx + hw - 1, 11);
  rect(hx + hw - 5, 7, 1, 2, EYE); rect(hx + hw - 2, 7, 1, 2, EYE); rect(hx + hw - 5, 6, 1, 1, WHITE); rect(hx + hw - 2, 6, 1, 1, WHITE);
  rect(hx + hw - 6, 9, 1, 1, BLUSH);
  if (R.tusks) { rect(hx + hw - 6, 10, 1, 2, BONE); rect(hx + hw - 2, 10, 1, 2, BONE); rect(hx + hw - 6, 6, 6, 1, R.skinD); }
  if (R.paint) { rect(hx + hw - 6, 8, 6, 1, R.paint); }
  if (R.ears) { rect(hx - 1, 6, 1, 2, R.skin); rect(hx - 2, 4, 1, 3, R.skin); rect(hx - 1, 7, 1, 1, R.skinD); }
  const h = look.helm;
  if (!h || h === 'circlet' || h === 'band' || h === 'feather') {
    rect(hx, 2, hw, 3, HAIR); rect(hx, 5, 2, 3, HAIR); rect(hx + 2, 2, hw - 4, 1, HAIR_L); rect(hx + hw - 3, 4, 2, 1, HAIR); rect(hx, 7, 1, 1, HAIR_D);
    clear(hx, 2); clear(hx + hw - 1, 2);
    if (R.longHair) { rect(hx, 5, 2, 9, HAIR); rect(hx + 1, 6, 1, 7, HAIR_L); rect(hx - 1, 8, 1, 5, HAIR_D); }
    if (R.topknot) { rect(hx + 3, 0, 3, 2, HAIR); rect(hx + 4, 0, 1, 1, HAIR_L); rect(hx + 3, 2, 3, 1, BONE); }
    if (look.hair === 'red') { rect(hx - 1, 4, 1, 3, HAIR); rect(hx + 1, 1, 3, 1, HAIR); }
  }
  if (h === 'circlet') { rect(hx, 4, hw, 1, GOLD); rect(hx + hw - 4, 4, 1, 1, C('#7ee0d0')); }
  if (h === 'band') { rect(hx, 4, hw, 1, T); rect(hx - 1, 4, 1, 3, T); rect(hx - 2, 6, 1, 2, TD); }
  if (h === 'feather') { rect(hx - 1, 1, hw + 1, 3, MATERIAL.leather[0]); rect(hx - 1, 3, hw + 2, 1, MATERIAL.leather[1]); rect(hx + 1, 1, 3, 1, MATERIAL.leather[2]); line(hx - 1, 2, hx - 4, 0, T); rect(hx - 3, 0, 1, 1, TL); rect(hx - 2, 2, 1, 1, TD); }
  if (h === 'hood') {
    const H0 = look.hoodC === 'team' ? T : M, H1 = look.hoodC === 'team' ? TD : MD, H2 = look.hoodC === 'team' ? TL : ML;
    rect(hx - 1, 1, hw + 2, 4, H0); rect(hx - 1, 5, 3, 7, H0); rect(hx - 1, 1, 2, 3, H1); rect(hx + 1, 1, hw - 3, 1, H2); rect(hx - 1, 5, 1, 7, H1); clear(hx - 1, 1); clear(hx + hw, 1);
  }
  if (h === 'cap') { rect(hx - 1, 1, hw + 2, 4, METAL); rect(hx - 1, 5, hw + 2, 1, METAL_D); rect(hx + 1, 1, 3, 1, METAL_L); clear(hx - 1, 1); clear(hx + hw, 1); }
  if (h === 'kettle') { rect(hx, 0, hw, 4, METAL); rect(hx - 2, 4, hw + 4, 1, METAL_D); rect(hx - 1, 4, hw + 2, 1, METAL); rect(hx + 1, 0, 3, 1, METAL_L); clear(hx, 0); clear(hx + hw - 1, 0); }
  if (h === 'straw') { rect(hx + 1, 0, hw - 2, 3, STRAW); rect(hx - 2, 3, hw + 4, 1, STRAW); rect(hx - 3, 4, hw + 6, 1, STRAW_D); rect(hx + 1, 2, hw - 2, 1, T); rect(hx + 2, 0, 2, 1, light(STRAW, 0.3)); }
  if (h === 'full') {
    rect(hx - 1, 1, hw + 2, 11, METAL); rect(hx - 1, 1, 2, 11, METAL_D); rect(hx + 2, 1, hw - 3, 1, METAL_L); rect(hx + 1, 2, 1, 8, METAL_L);
    rect(hx + hw - 6, 7, 6, 1, OUTLINE); rect(hx + hw - 4, 9, 1, 1, OUTLINE); rect(hx + hw - 2, 9, 1, 1, OUTLINE);
    if (look.plume) { rect(hx + 2, 0, 4, 1, T); rect(hx, 0, 2, 2, TD); rect(hx + 3, 0, 2, 1, TL); } else rect(hx + 3, 0, 3, 1, T);
    clear(hx - 1, 1); clear(hx + hw, 1);
  }
  if (h === 'horned') { rect(hx - 1, 1, hw + 2, 4, METAL_D); rect(hx, 1, hw, 1, METAL); rect(hx - 3, 0, 2, 3, BONE); rect(hx + hw + 1, 0, 2, 3, BONE); rect(hx - 4, -2, 1, 3, BONE); rect(hx + hw + 3, -2, 1, 3, BONE); clear(hx - 1, 1); clear(hx + hw, 1); }
  if (R.beard) {
    rect(hx + 1, 9, hw - 1, 4, HAIR); rect(hx + 2, 13, hw - 3, 3, HAIR); rect(hx + hw - 5, 8, 4, 1, HAIR);
    rect(hx + 3, 10, 1, 5, HAIR_L); rect(hx + hw - 3, 11, 1, 4, HAIR_D); rect(hx + 4, 15, 2, 1, GOLD); rect(hx + hw - 4, 14, 1, 1, GOLD);
  }
  // Near arm and weapon.
  const ax = tx + tw;           // the arm hangs just past the torso
  const w = bare ? 'none' : look.weapon;
  if (bare) { /* the arm and weapon are drawn separately, turned to face the blow */ }
  else if (w === 'bow' || w === 'crossbow' || w === 'javelin' && pose !== 'windup' && pose !== 'strike') {
    rect(ax, 13, 2, 4, MD); rect(ax + 1, 16, 2, 2, R.skin);
    if (w === 'bow') {
      const drawn = pose === 'windup';
      line(ax + 3, 6, ax + 5, 10, BOW); line(ax + 5, 10, ax + 5, 20, BOW); line(ax + 5, 20, ax + 3, 24, BOW); rect(ax + 5, 14, 1, 3, WOOD_L);
      const sx = drawn ? ax - 1 : ax + 3;
      line(ax + 3, 6, sx, 15, STRING); line(sx, 15, ax + 3, 24, STRING);
      if (drawn) { rect(ax - 1, 15, 10, 1, WOOD); rect(ax + 9, 14, 1, 3, METAL); rect(ax - 2, 14, 1, 3, WHITE); }
    } else if (w === 'crossbow') {
      rect(ax - 2, 15, 12, 2, WOOD_D); rect(ax - 2, 15, 12, 1, WOOD); rect(ax + 7, 11, 2, 10, METAL_D); rect(ax + 7, 11, 1, 10, METAL);
      if (pose === 'windup') rect(ax + 1, 14, 7, 1, STRING);
    } else { rect(ax + 2, 3, 1, 22, WOOD); rect(ax + 1, 1, 3, 3, METAL); rect(ax + 1, 1, 1, 1, METAL_L); }
  } else if (pose === 'windup') {
    // Weapon raised back over the shoulder.
    rect(ax - 1, 9, 3, 4, MD); rect(ax, 7, 2, 2, R.skin);
    if (w === 'sword') { rect(ax, 0, 2, 7, METAL); rect(ax, 0, 1, 7, METAL_L); rect(ax - 1, 6, 4, 1, WOOD_D); rect(ax, 7, 1, 1, GOLD); }
    else if (w === 'axe' || w === 'pick' || w === 'cleaver' || w === 'club' || w === 'greataxe') {
      line(ax - 5, 1, ax + 1, 9, WOOD);
      if (w === 'axe' || w === 'greataxe') { rect(ax - 8, -1, 4, w === 'greataxe' ? 7 : 5, METAL); rect(ax - 8, -1, 1, w === 'greataxe' ? 7 : 5, METAL_L); }
      else if (w === 'cleaver') rect(ax - 8, 0, 4, 4, METAL_D);
      else if (w === 'club') { rect(ax - 8, -1, 4, 5, WOOD_D); rect(ax - 8, -1, 2, 1, WOOD_L); }
      else rect(ax - 9, 1, 8, 1, METAL);
    } else if (w === 'javelin') { line(ax - 6, 0, ax + 4, 14, WOOD); rect(ax - 7, -1, 2, 2, METAL); }
    else { line(ax - 4, 0, ax + 4, 22, WOOD); rect(ax - 5, -2, 2, 3, w === 'fork' ? WOOD : METAL); }
  } else if (pose === 'strike') {
    // Weapon thrust or swung forward.
    rect(ax, 13, 4, 3, MD); rect(ax, 13, 4, 1, M); rect(ax + 4, 13, 2, 3, R.skin);
    if (w === 'sword') { rect(ax + 6, 14, 1, 1, WOOD_D); rect(ax + 6, 12, 1, 5, GOLD); rect(ax + 7, 13, 6, 2, METAL); rect(ax + 7, 13, 6, 1, METAL_L); }
    else if (w === 'axe' || w === 'pick' || w === 'cleaver' || w === 'club' || w === 'greataxe') {
      rect(ax + 5, 14, 7, 1, WOOD);
      if (w === 'axe' || w === 'greataxe') { rect(ax + 10, w === 'greataxe' ? 10 : 11, 3, w === 'greataxe' ? 9 : 7, METAL); rect(ax + 12, w === 'greataxe' ? 10 : 11, 1, w === 'greataxe' ? 9 : 7, METAL_L); }
      else if (w === 'cleaver') rect(ax + 10, 12, 4, 5, METAL_D);
      else if (w === 'club') { rect(ax + 9, 12, 5, 5, WOOD_D); rect(ax + 9, 12, 5, 1, WOOD_L); }
      else rect(ax + 11, 10, 1, 9, METAL);
    } else if (w === 'javelin') { rect(ax + 4, 14, 12, 1, WOOD); rect(ax + 16, 13, 2, 3, METAL); }
    else { line(ax - 6, 15, ax + 12, 14, WOOD); rect(ax + 12, 13, 3, 3, w === 'fork' ? WOOD : METAL); }
  } else {
    // At rest: the weapon held upright.
    rect(ax, 13, 2, 5, MD); rect(ax, 13, 2, 1, M); rect(ax, 18, 2, 2, R.skin);
    if (w === 'sword') { rect(ax + 2, 17, 1, 3, WOOD_D); rect(ax + 1, 19, 3, 1, GOLD); rect(ax + 2, 20, 1, 7, METAL); }
    else if (w === 'axe' || w === 'pick' || w === 'cleaver' || w === 'club' || w === 'greataxe') {
      rect(ax + 2, 9, 1, 14, WOOD);
      if (w === 'axe' || w === 'greataxe') { rect(ax + 3, 8, 3, w === 'greataxe' ? 8 : 5, METAL); rect(ax + 5, 8, 1, w === 'greataxe' ? 8 : 5, METAL_L); }
      else if (w === 'cleaver') rect(ax + 3, 9, 3, 4, METAL_D);
      else if (w === 'club') { rect(ax + 1, 6, 3, 5, WOOD_D); rect(ax + 1, 6, 1, 3, WOOD_L); }
      else rect(ax - 1, 9, 7, 1, METAL);
    } else {
      rect(ax + 2, 2, 1, 26, WOOD); rect(ax + 2, -1, 1, 4, w === 'fork' ? WOOD : METAL);
      if (w === 'fork') { rect(ax + 1, -1, 1, 2, WOOD); rect(ax + 3, -1, 1, 2, WOOD); } else { rect(ax + 1, 1, 3, 1, METAL); rect(ax + 1, 2, 3, 1, T); }
    }
  }
  oy = 0;
  // A soft outline: each edge pixel takes a dark shade of the colour it borders, which keeps the
  // figure crisp without the hard black of the old style.
  const out = px.slice();
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    if (px[y * 32 + x]) continue;
    const n = [x > 0 && px[y * 32 + x - 1], x < 31 && px[y * 32 + x + 1], y > 0 && px[(y - 1) * 32 + x], y < 31 && px[(y + 1) * 32 + x]].filter(Boolean);
    if (!n.length) continue;
    const c = n.reduce((a, b) => (a[0] + a[1] + a[2] < b[0] + b[1] + b[2] ? a : b));
    out[y * 32 + x] = [Math.round(c[0] * 0.28 + 8), Math.round(c[1] * 0.26 + 6), Math.round(c[2] * 0.26 + 6)];
  }
  return out;
}

function characterSheet(look, team, bare) {
  const c = document.createElement('canvas');
  c.width = 32 * 6; c.height = 32;
  const g = c.getContext('2d');
  const d = g.createImageData(c.width, c.height);
  ['idle', 'walkA', 'walkB', 'windup', 'strike'].forEach((pose, f) => {
    const px = paintCharacter(look, team, pose, bare);
    for (let i = 0; i < 32 * 32; i++) {
      if (!px[i]) continue;
      const x = f * 32 + (i % 32), y = Math.floor(i / 32), k = (y * c.width + x) * 4;
      d.data[k] = px[i][0]; d.data[k + 1] = px[i][1]; d.data[k + 2] = px[i][2]; d.data[k + 3] = 255;
    }
  });
  g.putImageData(d, 0, 0);
  // Dead frame: the idle pose lying on its side.
  g.save(); g.translate(5 * 32 + 16, 26); g.rotate(-Math.PI / 2); g.drawImage(c, 0, 0, 32, 32, -26, -16, 32, 32); g.restore();
  return c;
}

// ---------------------------------------------------------------- sprite cache
// What each kind of character wears and carries.
const LOOKS = {
  gunther: { mat: 'leather', helm: null, weapon: 'bow', cloak: 'long', skirt: false, hair: 'red', quiver: true },
  recruit: { mat: 'cloth', helm: 'straw', weapon: 'fork' },
  spear: { mat: 'mail', helm: 'kettle', shield: 'round', weapon: 'spear', pauldron: true },
  sword: { mat: 'plate', helm: 'full', plume: true, shield: 'heater', weapon: 'sword', tabard: true, pauldron: true },
  archer: { mat: 'leather', helm: 'feather', weapon: 'bow', cloak: 'short', quiver: true },
  elfscout: { body: 'elf', mat: 'elf', helm: 'hood', hoodC: 'team', weapon: 'bow', cloak: 'long', quiver: true },
  elfarcher: { body: 'elf', mat: 'elf', helm: null, weapon: 'bow', cloak: 'long', quiver: true },
  sentinel: { body: 'elf', mat: 'mail', helm: 'circlet', weapon: 'bow', cloak: 'long', pauldron: true },
  elfblade: { body: 'elf', mat: 'elf', helm: 'circlet', weapon: 'sword', cloak: 'long', sash: true },
  dwarfminer: { body: 'dwarf', mat: 'leather', helm: null, weapon: 'pick' },
  dwarfaxe: { body: 'dwarf', mat: 'mail', helm: 'cap', shield: 'round', weapon: 'axe', pauldron: true },
  ironguard: { body: 'dwarf', mat: 'plate', helm: 'full', shield: 'tower', weapon: 'axe', pauldron: true },
  dwarfxbow: { body: 'dwarf', mat: 'leather', helm: 'cap', weapon: 'crossbow', cloak: 'short' },
  corsair: { mat: 'cloth', helm: 'band', weapon: 'sword', cloak: 'short', sash: true },
  tidespear: { mat: 'mail', helm: 'kettle', shield: 'tower', weapon: 'spear' },
  harpooner: { mat: 'leather', helm: 'hood', hoodC: 'team', weapon: 'javelin' },
  tidebreaker: { mat: 'plate', helm: 'horned', weapon: 'greataxe', cloak: 'long', tabard: true, pauldron: true },
  grunt: { body: 'orc', mat: 'hide', helm: null, weapon: 'cleaver', legs: 'orc' },
  brute: { body: 'brute', mat: 'hide', helm: null, shield: 'round', weapon: 'club', legs: 'orc' },
  shaman: { body: 'orc', mat: 'hide', helm: 'hood', weapon: 'javelin', legs: 'orc', cloak: 'short' },
  warlord: { body: 'brute', mat: 'plate', helm: 'horned', weapon: 'greataxe', cloak: 'long', legs: 'orc', pauldron: true }
};
// Map sprite names from the troop list to the looks above. Orcs keep their own dark red colours.
const SPRITE_KIND = { gunther: 'gunther', archer: 'archer', grunt: 'grunt', brute: 'brute', shaman: 'shaman', warlord: 'warlord' };
const ORC_RED = '#8e3a2a';
const cache = {};

export function spriteFor(kind, team, bare) {
  const key = kind + team + (bare ? '~' : '');
  if (cache[key]) return cache[key];
  const look = LOOKS[kind] || LOOKS.recruit;
  let t = team;
  if (look.body === 'orc' || look.body === 'brute') t = ORC_RED;
  if (kind === 'gunther' || kind === 'gunthersword') t = '#f2c14e';
  const sheet = characterSheet(look, t, bare);
  return (cache[key] = sheet);
}

// Gunther's hair is auburn; the painter reads it from here.
BODY.gunther = Object.assign({}, BODY.human, { hair: C('#9a3a1e') });
LOOKS.gunther.body = 'gunther';
LOOKS.gunthersword = Object.assign({}, LOOKS.gunther, { weapon: 'sword', shield: 'heater', cloak: null, quiver: false });
LEGS.gunther = C('#4a3a2c');

function kindOf(sprite, kind) { return sprite === 'soldier' ? kind : SPRITE_KIND[sprite] || sprite; }
function sheetFor(sprite, kind, team, bare) { return spriteFor(kindOf(sprite, kind), team, bare); }

// ---------------------------------------------------------------- weapons that turn
// In battle the near arm and weapon are a separate little picture, painted pointing right and
// turned to face wherever the blow or the shot is going.
const SWUNG = { sword: 1, axe: 1, pick: 1, cleaver: 1, club: 1, greataxe: 1 };
const WW = 46, WH = 25, WPX = 14, WPY = 12;
const weaponCache = {};
function weaponSprite(kind, drawn) {
  const key = kind + (drawn ? '+' : '');
  if (weaponCache[key]) return weaponCache[key];
  const look = LOOKS[kind] || LOOKS.recruit, R = BODY[look.body || 'human'];
  const MD = MATERIAL[look.mat || 'cloth'][1], w = look.weapon;
  const px = new Array(WW * WH).fill(null);
  const rect = (x, y, wd, h, c) => { for (let j = y + WPY; j < y + WPY + h; j++) for (let i = x + WPX; i < x + WPX + wd; i++) if (i >= 0 && j >= 0 && i < WW && j < WH) px[j * WW + i] = c; };
  const line = (x0, y0, x1, y1, c) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1; for (let k = 0; k <= n; k++) rect(Math.round(x0 + (x1 - x0) * k / n), Math.round(y0 + (y1 - y0) * k / n), 1, 1, c); };
  if (w === 'bow') {
    line(5, -9, 7, -5, BOW); line(7, -5, 7, 5, BOW); line(7, 5, 5, 9, BOW);
    const sx = drawn ? -2 : 5;
    line(5, -9, sx, 0, STRING); line(sx, 0, 5, 9, STRING);
    if (drawn) { rect(-2, 0, 12, 1, WOOD); rect(10, -1, 2, 3, METAL); }
  } else if (w === 'crossbow') {
    rect(0, -1, 13, 2, WOOD_D); rect(10, -5, 2, 10, METAL_D);
    if (drawn) { line(10, -5, 3, 0, STRING); line(3, 0, 10, 4, STRING); rect(3, -1, 9, 1, METAL); }
  } else if (w === 'sword') { rect(5, -2, 1, 4, WOOD_D); rect(6, -1, 11, 2, METAL); rect(17, -1, 1, 1, METAL); }
  else if (w === 'axe' || w === 'greataxe') { rect(3, 0, w === 'axe' ? 12 : 15, 1, WOOD); rect(w === 'axe' ? 11 : 13, w === 'axe' ? -4 : -5, w === 'axe' ? 3 : 4, w === 'axe' ? 5 : 9, METAL); }
  else if (w === 'pick') { rect(3, 0, 12, 1, WOOD); rect(13, -4, 1, 9, METAL); }
  else if (w === 'cleaver') { rect(4, 0, 4, 1, WOOD); rect(8, -3, 6, 4, METAL_D); }
  else if (w === 'club') { rect(3, 0, 7, 1, WOOD); rect(9, -2, 6, 4, WOOD_D); }
  else if (w === 'javelin') { rect(-5, 0, 18, 1, WOOD); rect(13, -1, 2, 3, METAL); }
  else if (w === 'fork') { rect(-8, 0, 24, 1, WOOD); rect(16, -2, 1, 5, WOOD); rect(17, -2, 3, 1, WOOD); rect(17, 2, 3, 1, WOOD); rect(17, 0, 3, 1, WOOD); }
  else { rect(-9, 0, 27, 1, WOOD); rect(18, -1, 3, 3, METAL); rect(21, 0, 1, 1, METAL); }
  // The arm: sleeve from the shoulder, then the hand on the grip.
  rect(0, -1, 4, 2, MD); rect(3, -1, 2, 2, R.skin);
  const c = document.createElement('canvas');
  c.width = WW; c.height = WH;
  const g = c.getContext('2d'), d = g.createImageData(WW, WH);
  for (let y = 0; y < WH; y++) for (let x = 0; x < WW; x++) {
    let v = px[y * WW + x];
    if (!v && ((x > 0 && px[y * WW + x - 1]) || (x < WW - 1 && px[y * WW + x + 1]) || (y > 0 && px[(y - 1) * WW + x]) || (y < WH - 1 && px[(y + 1) * WW + x]))) v = OUTLINE;
    if (!v) continue;
    const k = (y * WW + x) * 4;
    d.data[k] = v[0]; d.data[k + 1] = v[1]; d.data[k + 2] = v[2]; d.data[k + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  return (weaponCache[key] = c);
}
// Does this unit swing its weapon in an arc (true) or thrust or shoot it (false)?
export function swings(sprite, kind) { return !!SWUNG[(LOOKS[kindOf(sprite, kind)] || LOOKS.recruit).weapon]; }

// Draws any unit sprite. anim is idle / walk / attack / dead; t is time in that anim.
// hold (battle only) = { a: angle the weapon points, push: pixels along it, drawn: bow at full draw }.
export function drawUnit(sprite, kind, team, x, y, scale, anim, t, flip, hold) {
  if (anim === 'dead') hold = null;
  const sheet = sheetFor(sprite, kind, team, !!hold);
  let col = 0;
  if (anim === 'walk') col = 1 + Math.floor(t * 6) % 2;
  else if (anim === 'dead') col = 5;
  else if (!hold && (anim === 'attack' || anim === 'cast')) col = t < 0.18 ? 3 : 4;
  drawFrame(sheet, 32, 32, col, 0, x, y - 14 * scale, scale, flip);
  if (!hold) return;
  const k = kindOf(sprite, kind), look = LOOKS[k] || LOOKS.recruit, R = BODY[look.body || 'human'];
  const left = Math.cos(hold.a) < 0;
  // The shoulder sits at the front edge of the chest.
  const sx = (R.tx + R.tw - 2 - 16) * (flip ? -1 : 1), sy = 14 + R.oy + (col ? 1 : 0) - 16;
  ctx.save();
  ctx.translate(snap(x + sx * scale), snap(y - 14 * scale + sy * scale));
  ctx.rotate(hold.a);
  if (left) ctx.scale(1, -1);
  ctx.drawImage(weaponSprite(k, hold.drawn), (-WPX + (hold.push || 0)) * scale, -WPY * scale, WW * scale, WH * scale);
  ctx.restore();
}

// A little covered wagon for merchant caravans on the world map.
export function drawWagon(x, y, team, flip) {
  ctx.save();
  ctx.translate(snap(x), snap(y));
  if (flip) ctx.scale(-1, 1);
  shadow(0, 4, 22);
  ctx.fillStyle = '#22180f'; ctx.fillRect(-20, -26, 36, 24);
  ctx.fillStyle = '#efe3c2'; ctx.fillRect(-18, -24, 32, 12);
  ctx.fillStyle = '#d6c79e'; ctx.fillRect(-18, -14, 32, 2);
  ctx.fillStyle = '#8a5a30'; ctx.fillRect(-18, -12, 32, 8);
  ctx.fillStyle = team; ctx.fillRect(-6, -24, 6, 12);
  ctx.fillStyle = '#3b2a1c'; ctx.fillRect(16, -8, 8, 2);
  // Wheels.
  ctx.fillStyle = '#22180f'; ctx.fillRect(-16, -6, 8, 8); ctx.fillRect(4, -6, 8, 8);
  ctx.fillStyle = '#6b4424'; ctx.fillRect(-14, -4, 4, 4); ctx.fillRect(6, -4, 4, 4);
  // Mule.
  ctx.fillStyle = '#22180f'; ctx.fillRect(22, -18, 14, 12);
  ctx.fillStyle = '#7d6a58'; ctx.fillRect(24, -16, 10, 6); ctx.fillRect(32, -20, 4, 6);
  ctx.fillRect(24, -10, 2, 6); ctx.fillRect(32, -10, 2, 6);
  ctx.restore();
}

// A banner on a pole, used above parties and settlements on the map.
export function drawBanner(x, y, colour) {
  x = snap(x); y = snap(y);
  ctx.fillStyle = '#22180f'; ctx.fillRect(x - 1, y - 2, 4, 26);
  ctx.fillStyle = '#c8b48a'; ctx.fillRect(x, y, 2, 24);
  // The cloth ripples: each strip of it rides a wave that runs out from the pole.
  const t = performance.now() / 1000;
  for (let k = 0; k < 4; k++) {
    const dy = k ? Math.round(Math.sin(t * 5 - k * 1.1 + x * 0.05) * (k * 0.6)) : 0, w = k === 3 ? 2 : 4;
    ctx.fillStyle = '#22180f'; ctx.fillRect(x + 1 + k * 4, y - 1 + dy, w + 2, 14);
    ctx.fillStyle = colour; ctx.fillRect(x + 2 + k * 4, y + dy, w, 12);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x + 2 + k * 4, y + 8 + dy, w, 4);
  }
}

// A still portrait of a unit as an image URL, for HTML menus such as the party roster.
const portraits = {};
export function portrait(sprite, kind, team) {
  const key = sprite + '|' + kind + '|' + team;
  if (portraits[key]) return portraits[key];
  const c = document.createElement('canvas'); c.width = 32; c.height = 32;
  c.getContext('2d').drawImage(sheetFor(sprite, kind, team), 0, 0, 32, 32, 0, 0, 32, 32);
  return (portraits[key] = c.toDataURL());
}
