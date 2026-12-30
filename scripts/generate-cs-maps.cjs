#!/usr/bin/env node
/**
 * STRIKE 3D — builds the layouts of the two Counter-Strike style bomb maps:
 * Dust II (`dust2`) and Mirage (`mirage`) (`public/assets/maps/<id>.layout.json`).
 *
 *   node scripts/generate-cs-maps.cjs           write the layouts
 *   node scripts/generate-cs-maps.cjs --check   only check them
 *
 * Same rules as the Arab city maps: reads the real Kenney model sizes, fails
 * if two solid props overlap or a spawn / bomb site sits inside a wall. Each
 * map has two bomb sites (A, B), T spawn (south) and CT spawn (north), lanes
 * named after the CS originals (see docs/CS-STUDY.md):
 *
 *   dust2  — Long A (east), Catwalk / Short (mid → A), Mid with Mid Doors,
 *            Tunnels (west → B), B Doors (CT → B)
 *   mirage — A Ramp (east), Connector (mid → A), Mid, Apartments (south-west → B)
 */
const fs = require('fs')
const path = require('path')

const ASSETS = path.join(__dirname, '..', 'public', 'assets')
const OUT_DIR = path.join(ASSETS, 'maps')
const QUARTER = Math.PI / 2
const HALF = 32
const TILE_Y = -0.05

// ── Model sizes (same reading as scripts/generate-arabic-maps.cjs) ─────────

const boundsCache = new Map()
const mul = (a, b) => {
  const out = new Array(16).fill(0)
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
  return out
}
const localMatrix = (node) => {
  const [tx, ty, tz] = node.translation ?? [0, 0, 0]
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1]
  const [sx, sy, sz] = node.scale ?? [1, 1, 1]
  return [
    (1 - 2 * (y * y + z * z)) * sx, (2 * (x * y + z * w)) * sx, (2 * (x * z - y * w)) * sx, 0,
    (2 * (x * y - z * w)) * sy, (1 - 2 * (x * x + z * z)) * sy, (2 * (y * z + x * w)) * sy, 0,
    (2 * (x * z + y * w)) * sz, (2 * (y * z - x * w)) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ]
}
const apply = (m, [x, y, z]) => [
  m[0] * x + m[4] * y + m[8] * z + m[12],
  m[1] * x + m[5] * y + m[9] * z + m[13],
  m[2] * x + m[6] * y + m[10] * z + m[14],
]
function modelBounds(asset) {
  if (boundsCache.has(asset)) return boundsCache.get(asset)
  const file = fs.readFileSync(path.join(ASSETS, 'kenney', asset))
  const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)))
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  const visit = (index, parent) => {
    const node = gltf.nodes[index]
    const world = mul(parent, localMatrix(node))
    for (const { attributes } of node.mesh === undefined ? [] : gltf.meshes[node.mesh].primitives) {
      const box = gltf.accessors[attributes.POSITION]
      for (let corner = 0; corner < 8; corner++) {
        const p = apply(world, [corner & 1 ? box.max[0] : box.min[0], corner & 2 ? box.max[1] : box.min[1], corner & 4 ? box.max[2] : box.min[2]])
        for (let i = 0; i < 3; i++) {
          min[i] = Math.min(min[i], p[i])
          max[i] = Math.max(max[i], p[i])
        }
      }
    }
    for (const child of node.children ?? []) visit(child, world)
  }
  for (const root of gltf.scenes[gltf.scene ?? 0].nodes) visit(root, identity)
  const bounds = { min, max }
  boundsCache.set(asset, bounds)
  return bounds
}

const round = (value) => Math.round(value * 1000) / 1000

function createLayout(mapId, extras = {}) {
  const props = []
  const solids = []
  function add(kit, model, x, z, scale, { rotY = 0, y = 0, solid = true, reactive, hp, desiredHeight } = {}) {
    const asset = `${kit}/Models/GLB format/${model}.glb`
    const { min, max } = modelBounds(asset)
    const cos = Math.cos(rotY)
    const sin = Math.sin(rotY)
    const cx = ((min[0] + max[0]) / 2) * scale
    const cz = ((min[2] + max[2]) / 2) * scale
    const prop = {
      asset,
      x: round(x - (cx * cos + cz * sin)),
      y: round(y),
      z: round(z - (cz * cos - cx * sin)),
      rotY: round(rotY),
      scale: round(scale),
    }
    if (desiredHeight !== undefined) prop.desiredHeight = desiredHeight
    if (reactive) Object.assign(prop, { reactive, hp })
    props.push(prop)
    if (solid) {
      const lx = ((max[0] - min[0]) / 2) * scale
      const lz = ((max[2] - min[2]) / 2) * scale
      solids.push({ name: `${model} (${x}, ${z})`, x, z, half: [lx, lz], rotY })
    }
  }
  return { add, props, solids, json: { version: 1, mapId, ...extras, props } }
}

function findOverlaps(solids) {
  const overlaps = []
  const axes = ({ rotY }) => [[Math.cos(rotY), -Math.sin(rotY)], [Math.sin(rotY), Math.cos(rotY)]]
  const reach = (solid, axis) =>
    axes(solid).reduce((sum, [x, z], i) => sum + Math.abs(x * axis[0] + z * axis[1]) * solid.half[i], 0)
  for (let i = 0; i < solids.length; i++) {
    for (let j = i + 1; j < solids.length; j++) {
      const [a, b] = [solids[i], solids[j]]
      const apart = [...axes(a), ...axes(b)].some(
        (axis) => Math.abs((b.x - a.x) * axis[0] + (b.z - a.z) * axis[1]) >= reach(a, axis) + reach(b, axis),
      )
      if (!apart) overlaps.push(`${a.name} overlaps ${b.name}`)
    }
  }
  return overlaps
}

function insideSolid(solids, x, z, margin = 0.6) {
  return solids.find((solid) => {
    const dx = x - solid.x
    const dz = z - solid.z
    const cos = Math.cos(-solid.rotY)
    const sin = Math.sin(-solid.rotY)
    const lx = dx * cos - dz * sin
    const lz = dx * sin + dz * cos
    return Math.abs(lx) < solid.half[0] + margin && Math.abs(lz) < solid.half[1] + margin
  })
}

/** Wall panels all the way round the map (not solid; the ground edge stops the player). */
function perimeter(map) {
  for (let at = -HALF + 2; at <= HALF - 2; at += 4) {
    map.add('prototype', 'wall', at, -HALF, 4, { rotY: QUARTER, solid: false })
    map.add('prototype', 'wall', at, HALF, 4, { rotY: QUARTER, solid: false })
    map.add('prototype', 'wall', -HALF, at, 4, { solid: false })
    map.add('prototype', 'wall', HALF, at, 4, { solid: false })
  }
}

/** Solid wall tiles (4 m each) along z = const from x0 to x1; `skip` tiles are left out (doorways). */
function wallAlongX(map, z, x0, x1, skip = [], model = 'wall') {
  for (let x = x0 + 2; x <= x1 - 2; x += 4) {
    if (skip.includes(x)) continue
    map.add('prototype', model, x, z, 4, { rotY: QUARTER })
  }
}

/** Solid wall tiles (4 m each) along x = const from z0 to z1; `skip` tiles are left out (doorways). */
function wallAlongZ(map, x, z0, z1, skip = [], model = 'wall') {
  for (let z = z0 + 2; z <= z1 - 2; z += 4) {
    if (skip.includes(z)) continue
    map.add('prototype', model, x, z, 4, { rotY: 0 })
  }
}

function paving(map, coords) {
  for (const x of coords) for (const z of coords) map.add('roads', 'tile-low', x, z, 8, { y: TILE_Y, solid: false })
}

// ── Dust II — desert bomb map ───────────────────────────────────────────────
// T spawn south (z ≈ 24), CT spawn north (z ≈ -27). A site east (20, -9), B site
// west (-21, -11). Long A runs up the east side, Catwalk joins mid to A, Mid
// runs x -4..4 with Mid Doors at z 0..4, Tunnels run up the west side.
function dust2() {
  const map = createLayout('dust2', {
    playerSpawn: { x: 0, y: 0.5, z: 24 },
    cs: {
      sites: { A: { x: 21, z: -9, r: 5.5 }, B: { x: -21, z: -11, r: 5.5 } },
      tSpawns: [[-8, 24], [-4, 24], [0, 24], [4, 24], [8, 24]],
      ctSpawns: [[-8, -27], [-4, -27], [0, -27], [4, -27], [8, -27]],
    },
    soft: [],
  })

  perimeter(map)

  // Mid: walls at x = ±6 from z -20 to 20. Mid Doors = the tile at z 2 left out
  // of the west wall (opening z 0..4); the Catwalk entrance = the tile at z -6
  // left out of the east wall (opening z -8..-4).
  wallAlongZ(map, -6, -20, 20, [2])
  wallAlongZ(map, 6, -20, 20, [-6])

  // Catwalk (mid → A): corridor z -8..-4, x 6..16.
  wallAlongX(map, -10, 8, 16)
  wallAlongX(map, -2, 8, 16)

  // Long A: corridor x 24..30, inner wall at x = 22 from z -4 to 20.
  wallAlongZ(map, 22, -4, 20)

  // Tunnels: corridor x -30..-26, inner wall at x = -24 from z -4 to 20.
  wallAlongZ(map, -24, -4, 20)

  // B Doors: wall along z = -20 from x -28 to -8, opening at x -20..-16.
  wallAlongX(map, -20, -28, -8, [-18])

  // ── Bombsites: cover to plant behind ──────────────────────────────────────
  // A site (21, -9): big box, double stack, barrels, A car on the long approach.
  map.add('survival', 'box-large', 24.5, -10.5, 5.2, { rotY: 0.15 })
  map.add('prototype', 'crate', 18.4, -13.2, 2.6, { rotY: 0.2, reactive: 'crate', hp: 70 })
  map.add('prototype', 'crate-color', 20.3, -13.2, 2.6, { rotY: -0.15, reactive: 'crate', hp: 70 })
  map.add('survival', 'barrel', 17, -5, 3.8)
  map.add('survival', 'barrel', 18.2, -5.4, 3.8)
  map.add('cars', 'sedan', 25.5, 6, 1.6, { rotY: QUARTER })
  map.add('prototype', 'crate', 27.2, 14, 2.6, { rotY: 0.3, reactive: 'crate', hp: 70 })

  // B site (-21, -11): crate stack, box, barrels, B car in the tunnel mouth.
  map.add('survival', 'box-large', -24, -8, 5.2, { rotY: -0.2 })
  map.add('prototype', 'crate', -19.4, -13, 2.6, { rotY: 0.3, reactive: 'crate', hp: 70 })
  map.add('prototype', 'crate-color', -17.3, -13, 2.6, { rotY: -0.2, reactive: 'crate', hp: 70 })
  map.add('prototype', 'crate', -18.65, -11.4, 1.4, { rotY: 0.5, reactive: 'crate', hp: 70 })
  map.add('survival', 'barrel', -26, -15, 3.8)
  map.add('survival', 'barrel', -25, -16.4, 3.8)
  map.add('cars', 'sedan', -27.5, -6, 1.6, { rotY: 0.05 })

  // Mid: Xbox in the middle, a crate by the doors.
  map.add('survival', 'box', 2.2, 8, 3.6, { rotY: 0.1 })
  map.add('prototype', 'crate', -2.4, 12, 2.6, { rotY: 0.4, reactive: 'crate', hp: 70 })
  map.add('prototype', 'crate', 0, 6, 2.2, { rotY: 0.1, reactive: 'crate', hp: 70 })

  // T spawn / outside: containers and crates as landmarks.
  map.add('structures', 'container-red', -16, 24, 1, { rotY: QUARTER })
  map.add('structures', 'container-blue', 16, 24, 1, { rotY: QUARTER })
  map.add('prototype', 'crate', -12, 20, 2.6, { rotY: 0.2, reactive: 'crate', hp: 70 })
  map.add('prototype', 'crate-color', 12, 20, 2.6, { rotY: -0.2, reactive: 'crate', hp: 70 })

  // CT spawn: sandbags either side, a crate by B doors and by CT mid.
  map.add('structures', 'sandbags', -14, -26, 1, { rotY: 0 })
  map.add('structures', 'sandbags', 14, -26, 1, { rotY: 0 })
  map.add('prototype', 'crate', -17, -15.5, 2.6, { rotY: 0.2, reactive: 'crate', hp: 70 })
  map.add('prototype', 'crate-color', 12, -22, 2.6, { rotY: -0.2, reactive: 'crate', hp: 70 })

  // Catwalk and tunnel clutter.
  map.add('survival', 'barrel', 12, 6.5, 3.8)
  map.add('prototype', 'crate', 10, 6, 2.2, { rotY: 0.15, reactive: 'crate', hp: 70 })
  map.add('survival', 'barrel', -27, 8, 3.8)
  map.add('prototype', 'crate', -27, 2, 2.2, { rotY: 0.2, reactive: 'crate', hp: 70 })
  map.add('prototype', 'crate-color', -27.5, 15, 2.4, { rotY: 0.1, reactive: 'crate', hp: 70 })

  // Palms and street lights along the outside (not in the lanes).
  map.add('nature', 'plant_bushLarge', -6, 28, 4, { solid: false })
  map.add('nature', 'plant_bushLarge', 6, 28, 4, { solid: false })
  map.add('roads', 'light-curved', -8, 18, 7.5, { rotY: 0, solid: false })
  map.add('roads', 'light-curved', 8, -22, 7.5, { rotY: Math.PI, solid: false })

  map.json.soft = [
    { kind: 'flag', x: 27, z: -4, rotY: 0.2, color: 'red' },
    { kind: 'flag', x: -27, z: -4, rotY: 3.2, color: 'blue' },
    { kind: 'pennants', x: 0, z: 20, rotY: QUARTER, length: 8, height: 5 },
  ]
  return map
}

// ── Mirage — palace / apartments bomb map ───────────────────────────────────
// T spawn south-east (12, 27), CT spawn north (-6, -27). A site east (20, -12),
// B site west (-20, -6). A Ramp up the east, Connector from mid to A,
// Apartments along the south-west to B.
function mirage() {
  const map = createLayout('mirage', {
    playerSpawn: { x: 12, y: 0.5, z: 27 },
    cs: {
      sites: { A: { x: 20, z: -12, r: 5.5 }, B: { x: -20, z: -6, r: 5.5 } },
      tSpawns: [[8, 27], [12, 27], [16, 27], [10, 29], [14, 29]],
      ctSpawns: [[-10, -27], [-6, -27], [-2, -27], [2, -27], [6, -27]],
    },
    soft: [],
  })

  perimeter(map)

  // Mid: walls at x = ±6, z -20..20; east wall opening z -8..-4 for the Connector,
  // west wall opening z 8..12 for the mid window shortcut.
  wallAlongZ(map, -6, -20, 20, [10])
  wallAlongZ(map, 6, -20, 20, [-6])

  // Connector: corridor z -8..-4, x 6..12 (walls at z = -10 and z = -2).
  wallAlongX(map, -10, 8, 12)
  wallAlongX(map, -2, 8, 12)

  // A Ramp: corridor x 24..30, inner wall at x = 22 from z -4 to 20.
  wallAlongZ(map, 22, -4, 20)

  // Apartments: corridor z 16..20, x -26..-10; south wall z = 22 with a door
  // at x -18..-14; north wall z = 14 with the connector to B at x -22..-18.
  wallAlongX(map, 22, -26, -10, [-16])
  wallAlongX(map, 14, -26, -12, [-20])

  // ── Bombsites ─────────────────────────────────────────────────────────────
  // A site (20, -12): palace boxes, firebox, default crates, a car on the ramp.
  map.add('survival', 'box-large', 23, -14, 5.2, { rotY: 0.1 })
  map.add('prototype', 'crate', 17.8, -9.2, 2.6, { rotY: 0.25, reactive: 'crate', hp: 70 })
  map.add('prototype', 'crate-color', 19.7, -9.2, 2.6, { rotY: -0.2, reactive: 'crate', hp: 70 })
  map.add('prototype', 'crate', 17.4, -14, 2.2, { rotY: 0.4, reactive: 'crate', hp: 70 })
  map.add('survival', 'barrel', 15, -8, 3.8)
  map.add('survival', 'barrel', 16.2, -8.6, 3.8)
  map.add('cars', 'sedan', 26.5, 4, 1.6, { rotY: QUARTER })
  map.add('prototype', 'crate', 27.2, 12, 2.6, { rotY: 0.2, reactive: 'crate', hp: 70 })

  // B site (-20, -6): van, crates, barrels, a box by the market.
  map.add('survival', 'box-large', -23, -1, 5.2, { rotY: -0.1 })
  map.add('prototype', 'crate', -18.2, -9.2, 2.6, { rotY: 0.2, reactive: 'crate', hp: 70 })
  map.add('prototype', 'crate-color', -16.3, -9.2, 2.6, { rotY: -0.3, reactive: 'crate', hp: 70 })
  map.add('survival', 'barrel', -23, -12, 3.8)
  map.add('cars', 'van', -26.5, -12, 1.6, { rotY: 0.05 })

  // Mid: a crate by the window, a barrel at the doors.
  map.add('prototype', 'crate', 2.6, 2, 2.6, { rotY: 0.2, reactive: 'crate', hp: 70 })
  map.add('survival', 'barrel', -2.6, -2, 3.8)
  map.add('survival', 'box', -2, 14, 3.4, { rotY: 0.1 })

  // Connector: a crate.
  map.add('prototype', 'crate-color', 10.8, -6, 1.6, { rotY: 0.25, reactive: 'crate', hp: 70 })

  // T spawn: containers and crates.
  map.add('structures', 'container-red', 0, 24, 1, { rotY: QUARTER })
  map.add('structures', 'container-blue', 22, 26, 1, { rotY: 0 })
  map.add('prototype', 'crate', 4, 20, 2.6, { rotY: 0.2, reactive: 'crate', hp: 70 })
  map.add('prototype', 'crate-color', 18, 20, 2.6, { rotY: -0.2, reactive: 'crate', hp: 70 })

  // CT spawn: sandbags, crates.
  map.add('structures', 'sandbags', -14, -26, 1, { rotY: 0 })
  map.add('structures', 'sandbags', 10, -26, 1, { rotY: 0 })
  map.add('prototype', 'crate', 16, -22, 2.6, { rotY: 0.2, reactive: 'crate', hp: 70 })
  map.add('prototype', 'crate-color', -14, -20, 2.6, { rotY: -0.2, reactive: 'crate', hp: 70 })

  // Apartments clutter.
  map.add('survival', 'barrel', -12, 18, 3.8)
  map.add('prototype', 'crate', -24, 18, 2.2, { rotY: 0.15, reactive: 'crate', hp: 70 })

  // Palms and lights outside the lanes.
  map.add('nature', 'plant_bushLarge', 4, 28, 4, { solid: false })
  map.add('nature', 'plant_bushLarge', 20, 28, 4, { solid: false })
  map.add('roads', 'light-curved', 0, 18, 7.5, { rotY: 0, solid: false })
  map.add('roads', 'light-curved', 12, -22, 7.5, { rotY: Math.PI, solid: false })

  map.json.soft = [
    { kind: 'flag', x: 27, z: -16, rotY: 0.2, color: 'red' },
    { kind: 'flag', x: -27, z: 4, rotY: 3.2, color: 'blue' },
    { kind: 'washing', x: -18, z: 18, rotY: QUARTER, length: 6, height: 4.6 },
  ]
  return map
}

// ── Check and write both ────────────────────────────────────────────────────

const MAPS = { dust2, mirage }
const checkOnly = process.argv.includes('--check')
let failed = false

for (const [id, build] of Object.entries(MAPS)) {
  const map = build()
  const { json } = map
  const overlaps = findOverlaps(map.solids)
  for (const overlap of overlaps) console.error(`${id}: ${overlap}`)
  if (overlaps.length) failed = true

  const spots = [
    ['playerSpawn', json.playerSpawn],
    ['site A', json.cs.sites.A],
    ['site B', json.cs.sites.B],
    ...json.cs.tSpawns.map(([x, z], i) => [`tSpawn ${i + 1}`, { x, z }]),
    ...json.cs.ctSpawns.map(([x, z], i) => [`ctSpawn ${i + 1}`, { x, z }]),
  ]
  for (const [name, spot] of spots) {
    if (Math.abs(spot.x) > HALF - 1.5 || Math.abs(spot.z) > HALF - 1.5) {
      console.error(`${id}: ${name} is outside the wall (${spot.x}, ${spot.z})`)
      failed = true
    }
    const hit = insideSolid(map.solids, spot.x, spot.z, 0.7)
    if (hit) {
      console.error(`${id}: ${name} (${spot.x}, ${spot.z}) is inside ${hit.name}`)
      failed = true
    }
  }
  console.log(`${id}: ${json.props.length} props, ${(json.soft ?? []).length} soft, ${overlaps.length} overlaps, sites A(${json.cs.sites.A.x},${json.cs.sites.A.z}) B(${json.cs.sites.B.x},${json.cs.sites.B.z})`)
  if (!checkOnly) {
    if (failed) continue
    fs.writeFileSync(path.join(OUT_DIR, `${id}.layout.json`), JSON.stringify(json) + '\n')
  }
}
if (failed) process.exitCode = 1
