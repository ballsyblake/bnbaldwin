// The island of Aldmoor: its coastline, roads, forests and hills.
// The whole map is worked out once at start into a grid, so asking "what ground is here?"
// is a quick lookup instead of maths every frame.

import { noise, seeded, dist } from './core.js';
import { WORLD_W, WORLD_H, WORLD_SCALE as K, MAP_K, SETTLEMENTS, ROADS, FACTIONS } from './data.js';

export const PX = 3 * MAP_K;               // one terrain pixel = 6 world pixels = 3 screen pixels at the map's zoom
const GW = WORLD_W / PX, GH = WORLD_H / PX;
export const ISLAND = { x: 1800 * K, y: 1250 * K, rx: 1660 * K, ry: 1060 * K };

// Ground types stored in the grid.
// RIVER counts as land (it is above BEACH) because every river can be waded, slowly.
export const T = { SEA: 0, SHALLOW: 1, BEACH: 2, GRASS: 3, FOREST: 4, HILLS: 5, ROAD: 6, RIVER: 7 };
// How fast parties move on each ground type.
const SPEED = [0, 0, 0.85, 1, 0.72, 0.78, 1.18, 0.5];
export const TERRAIN_NAME = ['sea', 'shallows', 'beach', 'grassland', 'forest', 'hills', 'road', 'river'];

// The look of the land, shared with the battlefield so both match: rich green grass, dark forest
// floor, cream paths and turquoise water, after the cosy painted maps Blake picked as a reference.
export const PAL = {
  grass: [[112, 170, 62], [100, 158, 56], [88, 146, 50]], tuft: [136, 188, 74], flower: [[246, 232, 150], [250, 250, 240]],
  forest: [[40, 88, 56], [34, 78, 50]], hills: [[128, 148, 80], [114, 134, 72], [146, 162, 94]], hillRock: [116, 112, 98],
  dirt: [228, 208, 148], dirtEdge: [196, 172, 112],
  deep: [26, 98, 140], sea: [34, 128, 168], shallow: [58, 170, 196], foam: [196, 238, 238],
  river: [[38, 140, 182], [52, 170, 206], [112, 208, 230]], sand: [234, 214, 150], sandDark: [212, 188, 124],
  cliff: [[132, 108, 84], [112, 90, 70], [94, 76, 60], [70, 56, 46]], lip: [58, 108, 44], plank: [[150, 102, 58], [118, 78, 42]]
};

// The rivers, as points in the island's own 3600 x 2400 space with a width at each point.
// They start in the hills and run to the sea, kept clear of every town and village.
const RIVERS = [
  [[1450, 360, 26], [1370, 640, 32], [1260, 930, 38], [1170, 1230, 42], [960, 1480, 46], [690, 1590, 50], [420, 1500, 54], [140, 1470, 60]],
  [[2260, 520, 26], [2300, 820, 32], [2250, 1060, 38], [2260, 1350, 42], [2170, 1620, 46], [2010, 1930, 50], [1960, 2260, 56]],
  [[2840, 1140, 24], [2930, 1320, 30], [2960, 1580, 36], [2860, 1860, 42], [2840, 2120, 48]]
];
// Smooth curve through the points (Catmull-Rom), one sample every few world pixels.
function riverSamples(pts) {
  const out = [], P = pts.map(([x, y, w]) => ({ x: x * K, y: y * K, w: w * K }));
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)];
    const n = Math.ceil(dist(b.x, b.y, c.x, c.y) / 8);
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (p0, p1, p2, p3) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
      const x = f(a.x, b.x, c.x, d.x), y = f(a.y, b.y, c.y, d.y);
      // The banks wander a little so the river is not a perfect tube.
      const w = (b.w + (c.w - b.w) * t) * (0.85 + 0.3 * noise(x / 300 + 7, y / 300 + 2));
      out.push({ x, y, w });
    }
  }
  return out;
}
export const riverLines = RIVERS.map(riverSamples);
// Which coasts are sandy beaches. The rest of the island ends in cliffs.
function beachy(x, y) { x /= K; y /= K; return noise(x / 520 + 31, y / 520 + 17) > 0.52; }

let grid = null, bridge = null, cliff = null;
export let terrainCanvas = null;
export const decor = [];                   // trees, rocks and houses, sorted top to bottom
export const waves = [];                   // spots where little wave glints appear

// How far a point is from the island's centre: under 1 is land, over 1 is sea.
export function shoreValue(x, y) {
  const dx = (x - ISLAND.x) / ISLAND.rx;
  const dy = (y - ISLAND.y) / ISLAND.ry;
  const angle = Math.atan2(dy, dx);
  x /= K; y /= K;   // the coastline keeps its shape as the island grows
  const wobble = 0.08 * Math.sin(angle * 3 + 0.6) + 0.06 * Math.sin(angle * 5 + 2.1) +
    0.2 * (noise(x / 340, y / 340) - 0.5) + 0.07 * (noise(x / 110 + 17, y / 110 + 5) - 0.5);
  return Math.hypot(dx, dy) - wobble;
}

// Forests grow where this noise is high. Hills are mostly in the north.
function forestValue(x, y) { x /= K; y /= K; return noise(x / 260 + 9, y / 260 + 3); }
function hillValue(x, y) { x /= K; y /= K; return noise(x / 300 + 21, y / 300 + 30) * 0.7 + (1000 - y) / 1500; }

export function terrainAt(x, y) {
  if (!grid || x < 0 || y < 0 || x >= WORLD_W || y >= WORLD_H) return T.SEA;
  return grid[Math.floor(y / PX) * GW + Math.floor(x / PX)];
}
export function isLand(x, y) { return terrainAt(x, y) >= T.BEACH; }
export function speedAt(x, y) { return SPEED[terrainAt(x, y)]; }

// Roads are gentle curves between settlements, worked out from the list in data.js.
const byId = id => SETTLEMENTS.find(s => s.id === id);
export const roadLines = ROADS.map(([a, b], k) => {
  const A = byId(a), B = byId(b), r = seeded(100 + k);
  const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
  const nx = -(B.y - A.y), ny = B.x - A.x, nl = Math.hypot(nx, ny);
  const bend = (r() - 0.5) * 0.35 * nl;
  const C = { x: mx + nx / nl * bend, y: my + ny / nl * bend };
  const pts = [];
  const n = Math.ceil(dist(A.x, A.y, B.x, B.y) / 12);
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    pts.push({ x: u * u * A.x + 2 * u * t * C.x + t * t * B.x, y: u * u * A.y + 2 * u * t * C.y + t * t * B.y });
  }
  return pts;
});

export function buildTerrain() {
  grid = new Uint8Array(GW * GH);
  const rnd = seeded(11);
  // 1. Ground type for every terrain pixel.
  for (let py = 0; py < GH; py++) {
    for (let px = 0; px < GW; px++) {
      const x = px * PX + 1, y = py * PX + 1;
      const v = shoreValue(x, y);
      let t;
      if (v > 1.12) t = T.SEA;
      else if (v > 1.0) t = T.SHALLOW;
      else if (v > 0.965 && beachy(x, y)) t = T.BEACH;
      else if (hillValue(x, y) > 0.78) t = T.HILLS;
      else if (forestValue(x, y) > 0.6) t = T.FOREST;
      else t = T.GRASS;
      grid[py * GW + px] = t;
    }
  }
  // 2. Cut the rivers, then stamp the roads on top: a road over a river is a bridge.
  for (const line of riverLines) {
    for (const p of line) {
      const cx = Math.floor(p.x / PX), cy = Math.floor(p.y / PX), r = p.w / PX;
      for (let j = -Math.ceil(r); j <= r; j++) for (let i = -Math.ceil(r); i <= r; i++) {
        if (i * i + j * j > r * r) continue;
        const k = (cy + j) * GW + (cx + i);
        if (k >= 0 && k < GW * GH && grid[k] >= T.BEACH) grid[k] = T.RIVER;
      }
    }
  }
  bridge = new Uint8Array(GW * GH);
  for (const line of roadLines) {
    for (const p of line) {
      const cx = Math.floor(p.x / PX), cy = Math.floor(p.y / PX);
      // Narrow next to the figures: a track, not a highway.
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        if (i * i + j * j > 5) continue;
        const k = (cy + j) * GW + (cx + i);
        if (grid[k] === T.RIVER) bridge[k] = 1;
        if (grid[k] >= T.BEACH) grid[k] = T.ROAD;
      }
    }
  }
  // 3. Paint the picture.
  terrainCanvas = document.createElement('canvas');
  terrainCanvas.width = GW; terrainCanvas.height = GH;
  const tctx = terrainCanvas.getContext('2d');
  const data = tctx.createImageData(GW, GH);
  const wet = t => t <= T.SHALLOW || t === T.RIVER;
  const at = (i, j) => (i < 0 || j < 0 || i >= GW || j >= GH) ? T.SEA : grid[j * GW + i];
  // The land stands up out of the water: wherever ground has water below it (further down the
  // screen), a rock face drops into the water, topped by an overhanging lip of grass. Beaches slope
  // gently instead, and bridges span the gap. cliff[] holds the row of the face (1 = lip) or 0.
  cliff = new Uint8Array(GW * GH);
  for (let px = 0; px < GW; px++) {
    let left = 0, depth = 0;
    for (let py = 1; py < GH; py++) {
      const k = py * GW + px, t = grid[k], up = grid[k - GW];
      if (!wet(up) && wet(t) && up !== T.BEACH && !bridge[k - GW]) { depth = t === T.RIVER ? 5 : 7; left = depth; }
      if (wet(t) && left > 0) { cliff[k] = depth - left + 1; left--; } else if (!wet(t)) left = 0;
    }
  }
  // Banks that run up and down the screen show a narrow strip of rock on the water side (9 and 10).
  const steep = t => !wet(t) && t !== T.BEACH;
  for (let py = 1; py < GH - 1; py++) for (let px = 2; px < GW - 2; px++) {
    const k = py * GW + px;
    if (cliff[k] || !wet(grid[k]) || bridge[k]) continue;
    if ((steep(grid[k - 1]) && !bridge[k - 1]) || (steep(grid[k + 1]) && !bridge[k + 1])) cliff[k] = 9;
    else if (steep(grid[k - 2]) || steep(grid[k + 2])) cliff[k] = 10;
  }
  const put = (k, c) => { const i = k * 4; data.data[i] = c[0]; data.data[i + 1] = c[1]; data.data[i + 2] = c[2]; data.data[i + 3] = 255; };
  const mix = (c, d, f) => [c[0] + (d[0] - c[0]) * f, c[1] + (d[1] - c[1]) * f, c[2] + (d[2] - c[2]) * f];
  for (let py = 0; py < GH; py++) {
    for (let px = 0; px < GW; px++) {
      const x = px * PX + 1, y = py * PX + 1, k = py * GW + px, t = grid[k];
      let c;
      const face = cliff[k];
      if (face) {
        // The rock face: a grass lip with tufts hanging over, then banded stone, darker at its foot.
        const depth = t === T.RIVER ? 5 : 7, row = face - 1;
        const streak = (px * 7 + (px >> 2) * 13) % 5;
        if (face === 9) c = (py >> 1) % 3 ? PAL.cliff[1] : PAL.cliff[2];
        else if (face === 10) c = PAL.cliff[3];
        else if (row === 0 || (row === 1 && (px * 31) % 7 < 2)) c = PAL.lip;
        else if (row >= depth - 1) c = PAL.cliff[3];
        else c = PAL.cliff[streak === 0 ? 2 : (streak === 3 && row < 3 ? 0 : (row > depth - 3 ? 2 : 1))];
      } else if (t === T.SEA || t === T.SHALLOW) {
        const v = shoreValue(x, y);
        // Foam where the water meets a cliff or a beach, a shadow just under a cliff's foot.
        const up = cliff[k - GW], up2 = cliff[k - 2 * GW];
        if (up && up < 9) c = PAL.foam;
        else if (up2 && up2 < 9) c = mix(PAL.shallow, PAL.deep, 0.35);
        else if (t === T.SHALLOW) c = v < 1.02 ? PAL.foam : PAL.shallow;
        else c = v < 1.25 ? PAL.sea : PAL.deep;
      } else if (t === T.RIVER) {
        // Flowing water: lighter ripple streaks, darker by the banks, foam under a cliff.
        const bank = !wet(at(px - 1, py)) || !wet(at(px + 1, py)) || !wet(at(px, py + 1));
        const ripple = noise(x / 60, y / 14), side = cliff[k - 1] >= 9 || cliff[k + 1] >= 9;
        if (cliff[k - GW] && cliff[k - GW] < 9) c = PAL.foam;
        else if ((cliff[k - 2 * GW] && cliff[k - 2 * GW] < 9) || bank || side) c = PAL.river[0];
        else c = ripple > 0.74 ? PAL.river[2] : PAL.river[1];
      } else if (t === T.BEACH) c = shoreValue(x, y) > 0.99 ? PAL.sandDark : PAL.sand;
      else if (t === T.ROAD) {
        if (bridge[k]) {
          // Planks across, with a dark rail along each side.
          const rail = !bridge[k - 1] || !bridge[k + 1] || !bridge[k - GW] || !bridge[k + GW];
          const side = grid[k - 1] !== T.ROAD || grid[k + 1] !== T.ROAD || grid[k - GW] !== T.ROAD || grid[k + GW] !== T.ROAD;
          c = side ? [74, 48, 28] : (rail ? PAL.plank[1] : PAL.plank[(px + py) % 3 ? 0 : 1]);
        } else {
          const edge = grid[k - 1] !== T.ROAD || grid[k + 1] !== T.ROAD || grid[k - GW] !== T.ROAD || grid[k + GW] !== T.ROAD;
          c = edge ? PAL.dirtEdge : PAL.dirt;
          if (!edge && rnd() < 0.02) c = PAL.dirtEdge;
        }
      } else if (t === T.HILLS) {
        const s = noise(x / 90 + 5, y / 90 + 5);
        c = s < 0.35 ? PAL.hills[1] : (s > 0.7 ? PAL.hills[2] : PAL.hills[0]);
        if (rnd() < 0.015) c = PAL.hillRock;
      } else if (t === T.FOREST) {
        // Dark forest floor; it only shows between the trunks, and makes the woods read as one mass.
        c = noise(x / 120, y / 120) < 0.5 ? PAL.forest[1] : PAL.forest[0];
        const edge = at(px - 1, py) !== T.FOREST || at(px + 1, py) !== T.FOREST || at(px, py - 1) !== T.FOREST || at(px, py + 1) !== T.FOREST;
        if (edge) c = mix(c, PAL.grass[2], 0.5);
      } else {
        const s = noise(x / 150 + 40, y / 150 + 40);
        c = s < 0.4 ? PAL.grass[2] : (s < 0.62 ? PAL.grass[1] : PAL.grass[0]);
        const r = rnd();
        if (r < 0.014) c = PAL.tuft;
        else if (r < 0.0152) c = PAL.flower[r < 0.0147 ? 0 : 1];
      }
      // The top of the land darkens a little at its edge, so the plateau has a rim.
      if (!face && !wet(t) && t !== T.BEACH && (wet(at(px, py + 1)) || wet(at(px - 1, py)) || wet(at(px + 1, py))) && !bridge[k]) c = PAL.lip;
      put(k, c);
    }
  }
  tctx.putImageData(data, 0, 0);

  // 4. Wave glints in the shallows.
  const wr = seeded(5);
  for (let k = 0; k < 9000 * MAP_K * MAP_K && waves.length < 900 * MAP_K * MAP_K; k++) {
    const x = wr() * WORLD_W, y = wr() * WORLD_H, v = shoreValue(x, y);
    if (v > 1.05 && v < 1.5 && !cliff[Math.floor(y / PX) * GW + Math.floor(x / PX)]) waves.push({ x, y, phase: wr() * Math.PI * 2 });
  }

  // Glints on the rivers too, drifting with the current.
  for (const line of riverLines) for (let i = 0; i < line.length; i += 3) {
    const p = line[i], a = wr() * Math.PI * 2, r = wr() * p.w * 0.7;
    const x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r, k = Math.floor(y / PX) * GW + Math.floor(x / PX);
    if (grid[k] === T.RIVER && !cliff[k]) waves.push({ x, y, phase: wr() * Math.PI * 2, river: true });
  }

  // 5. Trees in forests, rocks on hills, houses around settlements. The woods are packed close,
  // so from above they read as one dark canopy, the way the reference maps draw them.
  const tr = seeded(7), STEP = 24;
  const elves = SETTLEMENTS.filter(s => (s.race || FACTIONS[s.faction].race) === 'elf');
  for (let y = STEP; y < WORLD_H; y += STEP) {
    for (let x = STEP; x < WORLD_W; x += STEP) {
      const jx = x + (tr() - 0.5) * 20, jy = y + (tr() - 0.5) * 16;
      const t = terrainAt(jx, jy), r = tr();
      if (t < T.GRASS || t === T.ROAD || t === T.RIVER) continue;
      const below = terrainAt(jx, jy + 20), above = terrainAt(jx, jy - 20);
      if (below === T.ROAD || above === T.ROAD || below === T.RIVER || below <= T.SHALLOW) continue;
      if (SETTLEMENTS.some(s => dist(jx, jy, s.x, s.y) < 140)) continue;
      // Kinds of tree: 0 pine, 1 oak, 2 birch, 3 the silver trees of the elf woods. The woods are
      // mostly dark pines with round oaks mixed in; lone trees in the fields are oaks and birches.
      const elfWood = elves.some(s => dist(jx, jy, s.x, s.y) < 520 * K);
      const mix = noise(jx / 420 + 60, jy / 420 + 12) + (900 - jy / K) / 2600;
      const kind = elfWood && tr() < 0.7 ? 3 : (mix > 0.3 ? (tr() < 0.8 ? 0 : 1) : (tr() < 0.55 ? 0 : (tr() < 0.75 ? 1 : 2)));
      const h = tr();
      if (t === T.FOREST && r < 0.86) decor.push({ x: jx, y: jy, kind: 'tree', v: kind, h, wood: true });
      else if (t === T.GRASS && r < 0.016) decor.push({ x: jx, y: jy, kind: 'tree', v: kind === 0 ? 1 : kind, h });
      else if (t === T.GRASS && r < 0.02) decor.push({ x: jx, y: jy, kind: 'bush', v: Math.floor(tr() * 3), h });
      else if (t === T.HILLS && r < 0.035) decor.push({ x: jx, y: jy, kind: 'rock', v: Math.floor(tr() * 3), h });
      else if (t === T.HILLS && r < 0.1) decor.push({ x: jx, y: jy, kind: 'tree', v: 0, h });
    }
  }
  for (const s of SETTLEMENTS) {
    if (s.kind !== 'town' && s.kind !== 'village') continue;
    const spots = s.kind === 'town' ? [[-104, 0], [104, -4], [-84, 66], [88, 64], [-148, 34], [146, 30]] : [[-70, -14], [68, -18], [-54, 52], [60, 48], [-120, 22], [118, 16]];
    spots.forEach(([dx, dy], k) => decor.push({ x: s.x + dx, y: s.y + dy, kind: 'house', v: (k + s.x) % 3, row: s.kind === 'village' ? 1 : 0, site: s, h: ((k * 37 + s.x) % 100) / 100 }));
  }
  decor.sort((a, b) => a.y - b.y);
}

// The same island in each season. Summer is the picture painted above; the others are made from it
// the first time they are needed: flowers in spring, yellowing grass in autumn, snow in winter.
const looks = {};
export function terrainLook(season) {
  if (season === 1 || !terrainCanvas) return terrainCanvas;
  if (looks[season]) return looks[season];
  const c = document.createElement('canvas');
  c.width = GW; c.height = GH;
  const g = c.getContext('2d');
  g.drawImage(terrainCanvas, 0, 0);
  const img = g.getImageData(0, 0, GW, GH), d = img.data, rnd = seeded(90 + season);
  const FLOWERS = [[250, 240, 250], [255, 214, 232], [250, 226, 120]];
  for (let k = 0; k < GW * GH; k++) {
    const t = grid[k], i = k * 4;
    if (t < T.BEACH) continue;
    if (cliff[k] > 1) continue;
    if (t === T.RIVER && !cliff[k]) { if (season === 3) { const to = [214, 236, 246], f = 0.55; d[i] += (to[0] - d[i]) * f; d[i + 1] += (to[1] - d[i + 1]) * f; d[i + 2] += (to[2] - d[i + 2]) * f; } continue; }
    if (bridge[k]) continue;
    let to = null, f = 0;
    if (season === 0) { if (t !== T.ROAD && t !== T.BEACH && t !== T.FOREST && rnd() < 0.003) { to = FLOWERS[Math.floor(rnd() * 3)]; f = 1; } else if (t === T.GRASS) { to = [170, 214, 96]; f = 0.16; } }
    else if (season === 2) { if (t === T.GRASS || t === T.FOREST || t === T.HILLS) { to = [190, 158, 70]; f = t === T.FOREST ? 0.3 : 0.34; if (t === T.FOREST && rnd() < 0.03) { to = [204, 110, 44]; f = 0.7; } } }
    else { to = [238, 243, 247]; f = t === T.ROAD ? 0.38 : (t === T.BEACH ? 0.3 : 0.74 + (rnd() < 0.04 ? 0.2 : 0)); if (t === T.FOREST) f -= 0.08; }
    if (!to) continue;
    d[i] += (to[0] - d[i]) * f; d[i + 1] += (to[1] - d[i + 1]) * f; d[i + 2] += (to[2] - d[i + 2]) * f;
  }
  g.putImageData(img, 0, 0);
  return (looks[season] = c);
}

// Finds the nearest land spot to (x, y), searching outwards. Used to keep parties on the island.
export function nearestLand(x, y) {
  if (isLand(x, y)) return { x, y };
  for (let r = 20; r < 1200 * MAP_K; r += 20) {
    for (let a = 0; a < Math.PI * 2; a += 0.3) {
      const nx = x + Math.cos(a) * r, ny = y + Math.sin(a) * r;
      if (isLand(nx, ny) && terrainAt(nx, ny) !== T.BEACH) return { x: nx, y: ny };
    }
  }
  return { x: ISLAND.x, y: ISLAND.y };
}
