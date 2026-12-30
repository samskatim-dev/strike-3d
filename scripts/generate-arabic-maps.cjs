#!/usr/bin/env node
/**
 * STRIKE 3D — builds the layouts of the five Arabic city maps:
 * Damascus, Amman, Cairo, Riyadh and Casablanca
 * (`public/assets/maps/<id>.layout.json`).
 *
 *   node scripts/generate-arabic-maps.cjs           write the layouts
 *   node scripts/generate-arabic-maps.cjs --check   only check them
 *
 * Same rules as Beirut: reads the real Kenney model sizes, fails if two solid
 * props overlap or a spawn / patrol point sits inside a wall, and each city has
 * a layout of its own (shape, lanes, cover and landmarks).
 */
const fs = require('fs')
const path = require('path')

const ASSETS = path.join(__dirname, '..', 'public', 'assets')
const OUT_DIR = path.join(ASSETS, 'maps')
const QUARTER = Math.PI / 2
const HALF = 32
const TILE_Y = -0.05

// ── Model sizes (same reading as scripts/generate-beirut.cjs) ──────────────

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
const point = ([x, z]) => ({ x, y: 0.5, z })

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

  return {
    add,
    props,
    solids,
    json: { version: 1, mapId, ...extras, props },
  }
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

/** Wall panels all the way round the map, with a window here and there (not solid). */
function perimeter(map, windows = [-22, -6, 6, 22]) {
  for (let at = -HALF + 2; at <= HALF - 2; at += 4) {
    map.add('prototype', 'wall', at, -HALF, 4, { rotY: QUARTER, solid: false })
    map.add('prototype', 'wall', at, HALF, 4, { rotY: QUARTER, solid: false })
    map.add('prototype', 'wall', -HALF, at, 4, { solid: false })
    map.add('prototype', 'wall', HALF, at, 4, { solid: false })
  }
  for (const at of windows) {
    map.add('prototype', 'wall-window-small', at, -HALF, 4, { rotY: QUARTER, solid: false })
    map.add('prototype', 'wall-window-small', at, HALF, 4, { rotY: QUARTER, solid: false })
  }
}

/** Square paving of `roads/tile-low` tiles (8 m each) around the centre. */
function paving(map, coords) {
  for (const x of coords) for (const z of coords) map.add('roads', 'tile-low', x, z, 8, { y: TILE_Y, solid: false })
}

/** A road tile (not solid, sits just above the ground). */
function road(map, model, x, z, rotY = 0) {
  map.add('roads', model, x, z, 8, { rotY, y: TILE_Y, solid: false })
}

// ── Damascus — الحارة الشامية ───────────────────────────────────────────────
function damascus() {
  const map = createLayout('damascus', {
    playerSpawn: { x: 0, y: 0.5, z: 24 },
    enemies: [
      { x: -15, y: 0.5, z: -18, rotY: 0.8, patrolId: 1 },
      { x: 15, y: 0.5, z: -18, rotY: -0.8, patrolId: 2 },
      { x: 0, y: 0.5, z: -18, rotY: 3.14, territoryRadius: 8 },
      { x: -10, y: 0.5, z: -8, rotY: 0.3, patrolId: 1 },
      { x: 10, y: 0.5, z: -8, rotY: -0.3, patrolId: 2 },
      { x: -10, y: 0.5, z: 8, rotY: 0.6, patrolId: 3 },
      { x: 10, y: 0.5, z: 8, rotY: -0.6, patrolId: 3 },
      { x: 25, y: 0.5, z: -4, rotY: 1.6, territoryRadius: 7 },
      { x: -25, y: 0.5, z: 4, rotY: 1.6, territoryRadius: 7 },
    ],
    waypoints: [
      { id: 1, points: [[-15, -18], [-18.5, -9], [-8, -14], [-10, -2]].map(point) },
      { id: 2, points: [[15, -18], [18.5, -9], [8, -14], [10, -2]].map(point) },
      { id: 3, points: [[-12, 12], [0, 17.5], [12, 12], [0, 8]].map(point) },
    ],
    soft: [],
  })

  perimeter(map)
  paving(map, [-16, -8, 0, 8, 16])

  // The stone fountain, ringed by four low benches.
  map.add('industrial', 'detail-tank', 0, 0, 4.4, { rotY: 0 })
  for (const [x, z, rot] of [[0, -4.6, 0], [0, 4.6, 0], [-4.6, 0, QUARTER], [4.6, 0, QUARTER]]) {
    map.add('prototype', 'wall-low', x, z, 2.6, { rotY: rot })
  }

  // The two arcades: 4 m stone bays down the street, open in the middle.
  for (const x of [-17, 17]) {
    for (const z of [-20, -16, -12, -8, 8, 12, 16, 20]) {
      const model = z % 8 === 0 ? 'wall-window-medium' : 'wall'
      map.add('prototype', model, x, z, 4, { rotY: 0 })
    }
  }

  // The old houses in the four corners and at the north end.
  map.add('suburban', 'building-type-e', -25, -25, 8, { rotY: 0 })
  map.add('suburban', 'building-type-c', 25, -25, 8, { rotY: 0 })
  map.add('suburban', 'building-type-g', -25, 25, 8, { rotY: Math.PI })
  map.add('suburban', 'building-type-a', 25, 25, 8, { rotY: Math.PI })
  map.add('suburban', 'building-type-k', 0, -27, 8, { rotY: 0 })

  // Low partition walls that make the side alleys.
  for (const [x, z, rot] of [
    [-21, -6, QUARTER], [-21, 6, QUARTER], [21, -6, QUARTER], [21, 6, QUARTER],
    [-6, -19, 0], [6, -19, 0],
  ]) map.add('prototype', 'wall-low', x, z, 3, { rotY: rot })

  // Souk stalls: canvas tents, crates and boxes down the middle of the street.
  for (const [x, z, rot] of [[-7, -10, 0.2], [7, -10, -0.2], [-7, 10, 0.15], [7, 10, -0.15]]) {
    map.add('survival', 'tent-canvas', x, z, 6.5, { rotY: rot })
  }
  for (const [x, z, rot, model] of [
    [-13, -15, 0.4, 'crate'], [13, -15, -0.4, 'crate-color'], [-13, 15, 0.3, 'crate'], [13, 15, -0.3, 'crate-color'],
    [0, -13, 0.2, 'crate'], [0, 14, -0.2, 'crate-color'], [-6, -16, 0.1, 'crate'], [6, 16, -0.1, 'crate'],
  ]) map.add('prototype', model, x, z, 2.6, { rotY: rot, reactive: 'crate', hp: 70 })
  for (const [x, z, rot] of [[-2.6, -7.5, 0.2], [2.6, 8, -0.2], [21, -8, 0.4], [-21, 8, -0.4]]) {
    map.add('survival', 'box', x, z, 5.2, { rotY: rot })
  }

  // Containers closing the north end of the street.
  map.add('structures', 'container-red', -11, -22, 1, { rotY: 0 })
  map.add('structures', 'container-blue', 11, -22, 1, { rotY: 0 })

  // Barrels, a covered car in each side lane, a palm by each corner.
  for (const [x, z] of [[-14, 0], [14, 0], [-14, 18], [15.5, -22], [22, 18]]) map.add('survival', 'barrel', x, z, 3.8)
  map.add('cars', 'sedan', -23, -12, 1.6, { rotY: 0.1 })
  map.add('cars', 'van', 23, 12, 1.6, { rotY: 3.2 })
  for (const [x, z] of [[-21, -15], [21, 15]]) map.add('suburban', 'tree-large', x, z, 7)
  for (const [x, z] of [[-23, 0], [22, 0]]) map.add('nature', 'plant_bushLarge', x, z, 4)
  for (const [x, z, rot] of [[-10, -18, 0], [10, 18, Math.PI]]) map.add('roads', 'light-curved', x, z, 7.5, { rotY: rot })

  map.json.soft = [
    { kind: 'washing', x: -17, z: -18, rotY: QUARTER, length: 6, height: 4.6 },
    { kind: 'washing', x: 17, z: 18, rotY: QUARTER, length: 6, height: 4.6 },
    { kind: 'pennants', x: 0, z: -15, rotY: 0, length: 10, height: 5 },
    { kind: 'flag', x: -27, z: 14, rotY: 0.2, color: 'red' },
    { kind: 'flag', x: 27, z: -14, rotY: 3.2, color: 'blue' },
    { kind: 'punchbag', x: -20, z: 8, rotY: 0, height: 3.2 },
  ]
  return map
}

// ── Amman — الجبل ───────────────────────────────────────────────────────────
function amman() {
  const map = createLayout('amman', {
    playerSpawn: { x: 4, y: 0.5, z: 22 },
    enemies: [
      { x: -15, y: 0.5, z: -15, rotY: 0.7, patrolId: 1 },
      { x: 15, y: 0.5, z: -15, rotY: -0.7, patrolId: 2 },
      { x: 0, y: 0.5, z: -18, rotY: 3.1, territoryRadius: 8 },
      { x: -10, y: 0.5, z: -6, rotY: 0.4, patrolId: 1 },
      { x: 10, y: 0.5, z: -6, rotY: -0.4, patrolId: 2 },
      { x: -6, y: 0.5, z: 10, rotY: 0.9, territoryRadius: 9 },
      { x: 14, y: 0.5, z: 10, rotY: -0.9, territoryRadius: 9 },
      { x: 0, y: 0.5, z: 2, rotY: 0, territoryRadius: 8 },
    ],
    waypoints: [
      { id: 1, points: [[-15, -15], [-10, -10], [-14, -2], [-8, 4]].map(point) },
      { id: 2, points: [[15, -15], [10, -10], [14, -2], [8, 4]].map(point) },
    ],
    soft: [],
  })

  perimeter(map)
  paving(map, [-8, 0, 8])

  // Hills beyond the north wall — the mountain the quarter climbs.
  map.add('structures', 'hill-large', 0, -44, 1, { solid: false })
  map.add('structures', 'hill-small', -26, -36, 1.1, { solid: false })
  map.add('structures', 'hill-small', 26, -36, 1.1, { solid: false })

  // Stone houses terraced round the plaza.
  map.add('suburban', 'building-type-e', -24, -20, 8, { rotY: 0 })
  map.add('suburban', 'building-type-c', 24, -20, 8, { rotY: 0 })
  map.add('suburban', 'building-type-k', -24, 20, 8, { rotY: Math.PI })
  map.add('suburban', 'building-type-a', 24, 20, 8, { rotY: Math.PI })
  map.add('suburban', 'building-type-g', 0, -26, 8, { rotY: 0 })
  map.add('suburban', 'building-type-b', -12, 26, 8, { rotY: Math.PI })
  map.add('suburban', 'building-type-i', 12, 26, 8, { rotY: Math.PI })

  // Two terraces with metal stairs: the high ground of the quarter.
  map.add('structures', 'platform-metal', -16, 8, 1.2, { rotY: 0 })
  map.add('structures', 'stairs-metal', -16, 11.4, 0.9, { rotY: Math.PI })
  map.add('structures', 'platform-metal', 16, 8, 1.2, { rotY: 0 })
  map.add('structures', 'stairs-metal', 16, 11.4, 0.9, { rotY: Math.PI })

  // Low stone walls and sandbags as cover across the plaza.
  for (const [x, z, rot] of [
    [-6, -6, 0], [6, -6, 0], [-6, 6, QUARTER], [6, 6, QUARTER],
    [-18, -4, QUARTER], [18, -4, QUARTER],
  ]) map.add('prototype', 'wall-low', x, z, 3, { rotY: rot })
  for (const [x, z, rot] of [[-9, 0, QUARTER], [9, 0, QUARTER], [0, -10, 0]]) {
    map.add('structures', 'sandbags', x, z, 1, { rotY: rot })
  }

  // Containers and cars in the side lanes.
  map.add('structures', 'container-red', -11, -17, 1, { rotY: 0 })
  map.add('structures', 'container-blue', 11, -17, 1, { rotY: 0 })
  map.add('cars', 'sedan', -23, 2, 1.6, { rotY: 0.05 })
  map.add('cars', 'truck', 23, -6, 1.6, { rotY: 3.1 })

  // Crates, boxes and barrels.
  for (const [x, z, rot, model] of [
    [-4, -14, 0.2, 'crate'], [4, -14, -0.2, 'crate-color'], [-10, 14, 0.3, 'crate'],
    [10, 14, -0.3, 'crate-color'], [0, 14, 0.1, 'crate'],
  ]) map.add('prototype', model, x, z, 2.6, { rotY: rot, reactive: 'crate', hp: 70 })
  for (const [x, z, rot] of [[-2, 16, 0.2], [20, 4, -0.3]]) map.add('survival', 'box-large', x, z, 5.2, { rotY: rot })
  for (const [x, z] of [[-13, -10], [13, -10], [-11, 19], [11, 19]]) map.add('survival', 'barrel', x, z, 3.8)

  // Olive trees and bushes.
  for (const [x, z] of [[-14, 16], [14, 16], [-19, 12], [19, -12]]) map.add('nature', 'tree_oak', x, z, 5.5)
  for (const [x, z] of [[-15, -22], [15, -22]]) map.add('nature', 'plant_bushLarge', x, z, 4)
  for (const [x, z, rot] of [[-8, 20, 0], [8, -20, Math.PI]]) map.add('roads', 'light-curved', x, z, 7.5, { rotY: rot })

  map.json.soft = [
    { kind: 'flag', x: -28, z: -28, rotY: 0.3, color: 'red' },
    { kind: 'pennants', x: 0, z: 18, rotY: 0, length: 8, height: 5 },
    { kind: 'net', x: -22, z: 10, rotY: 0, size: [4, 3] },
    { kind: 'ball', x: 6, z: 16, rotY: 0 },
  ]
  return map
}

// ── Cairo — الشارع القديم ───────────────────────────────────────────────────
function cairo() {
  const map = createLayout('cairo', {
    playerSpawn: { x: -1, y: 0.5, z: 26 },
    enemies: [
      { x: -17, y: 0.5, z: -17, rotY: 0.9, patrolId: 1 },
      { x: 17, y: 0.5, z: -17, rotY: -0.9, patrolId: 2 },
      { x: 0, y: 0.5, z: -18.5, rotY: 3.1, territoryRadius: 6 },
      { x: -8.5, y: 0.5, z: -14, rotY: 0.2, patrolId: 1 },
      { x: 8.5, y: 0.5, z: -10, rotY: -0.2, patrolId: 2 },
      { x: -8.5, y: 0.5, z: 8, rotY: 0.5, patrolId: 3 },
      { x: 12, y: 0.5, z: 8, rotY: -0.5, patrolId: 3 },
      { x: 24, y: 0.5, z: 0, rotY: 1.6, territoryRadius: 7 },
      { x: -24, y: 0.5, z: 0, rotY: 1.6, territoryRadius: 7 },
    ],
    waypoints: [
      { id: 1, points: [[-17, -17], [-10, -17], [-10, -4], [-15, -4]].map(point) },
      { id: 2, points: [[17, -17], [11, -17], [11, -4], [15, -4]].map(point) },
      { id: 3, points: [[-12, 12], [-12, 20], [-4, 20], [0, 22]].map(point) },
    ],
    soft: [],
  })

  perimeter(map)

  // The main street (north–south) and the cross alley (east–west).
  road(map, 'road-crossroad', 0, 0)
  for (const at of [8, 16, 24]) {
    road(map, 'road-straight', 0, at, QUARTER)
    road(map, 'road-straight', 0, -at, QUARTER)
    road(map, 'road-straight', at, 0)
    road(map, 'road-straight', -at, 0)
  }

  // Old tall buildings down both sides of the street.
  map.add('industrial', 'building-a', -23, -18, 6, { rotY: QUARTER })
  map.add('industrial', 'building-b', -23, 14, 6, { rotY: QUARTER })
  map.add('industrial', 'building-a', 23, -12, 6, { rotY: QUARTER })
  map.add('industrial', 'building-b', 23, 18, 6, { rotY: QUARTER })

  // The mosque wall with its two minarets at the north end.
  map.add('industrial', 'building-c', 0, -27, 6, { rotY: 0 })
  map.add('industrial', 'chimney-medium', -10, -25, 14, { rotY: 0 })
  map.add('industrial', 'chimney-medium', 10, -25, 14, { rotY: 0 })

  // Market: canvas tents along the street, containers as stalls.
  for (const [x, z, rot] of [[-7, -10, 0.1], [7, 10, -0.1]]) map.add('survival', 'tent-canvas', x, z, 6.5, { rotY: rot })
  map.add('structures', 'container-blue', 8, -16, 1, { rotY: QUARTER })
  map.add('structures', 'container-red', -8, 16, 1, { rotY: QUARTER })
  for (const [x, z, rot, model] of [
    [-2.6, -16, 0.1, 'crate'], [2.6, -16, -0.1, 'crate-color'], [-2.6, -5, 0.2, 'crate'],
    [2.6, 15, -0.2, 'crate-color'], [-2.6, 6, 0.1, 'crate'], [2.6, 6, -0.1, 'crate-color'],
  ]) map.add('prototype', model, x, z, 2.6, { rotY: rot, reactive: 'crate', hp: 70 })
  for (const [x, z, rot] of [[-8, -20, 0.2], [5, 20, -0.2], [18, -2, 0.3], [-18, 2, -0.3]]) {
    map.add('survival', 'box', x, z, 5.2, { rotY: rot })
  }
  for (const [x, z, rot] of [[-6, 0, QUARTER], [6, 0, QUARTER]]) map.add('prototype', 'wall-low', x, z, 2.6, { rotY: rot })

  // Cars and clutter in the street.
  map.add('cars', 'sedan', 3, -8, 1.6, { rotY: 0.05 })
  map.add('cars', 'truck', -3, 15, 1.6, { rotY: 3.1 })
  map.add('cars', 'van', 3, 22, 1.6, { rotY: 1.55 })
  for (const [x, z] of [[-11, -21], [11, -21], [3.5, 8], [-3.5, 22]]) map.add('survival', 'barrel', x, z, 3.8)
  for (const [x, z, rot] of [[-14, -6, 0], [14, 6, Math.PI], [-14, 22, 0]]) map.add('roads', 'light-curved', x, z, 7.5, { rotY: rot })
  for (const [x, z] of [[-14, -14], [14, 14]]) map.add('nature', 'tree_default', x, z, 5)
  for (const [x, z] of [[-4, -24], [4, 24]]) map.add('roads', 'construction-cone', x, z, 7, { solid: false })

  map.json.soft = [
    { kind: 'pennants', x: 0, z: -7, rotY: QUARTER, length: 12, height: 5 },
    { kind: 'washing', x: 0, z: 7, rotY: QUARTER, length: 12, height: 5 },
    { kind: 'flag', x: -27, z: 27, rotY: 0.2, color: 'red' },
    { kind: 'flag', x: 27, z: -27, rotY: 3.3, color: 'blue' },
    { kind: 'tyre', x: 12, z: -22, rotY: 0 },
  ]
  return map
}

// ── Riyadh — الحي النجدي ──────────────────────────────────────────────────
function riyadh() {
  const map = createLayout('riyadh', {
    playerSpawn: { x: 0, y: 0.5, z: 22 },
    enemies: [
      { x: -15, y: 0.5, z: -16, rotY: 0.8, patrolId: 1 },
      { x: 15, y: 0.5, z: -16, rotY: -0.8, patrolId: 2 },
      { x: 0, y: 0.5, z: -20, rotY: 3.1, territoryRadius: 8 },
      { x: -10, y: 0.5, z: -8, rotY: 0.3, patrolId: 1 },
      { x: 10, y: 0.5, z: -8, rotY: -0.3, patrolId: 2 },
      { x: -10, y: 0.5, z: 8, rotY: 0.6, patrolId: 3 },
      { x: 10, y: 0.5, z: 8, rotY: -0.6, patrolId: 3 },
      { x: 23, y: 0.5, z: 0, rotY: 1.6, territoryRadius: 7 },
      { x: -23, y: 0.5, z: 0, rotY: 1.6, territoryRadius: 7 },
    ],
    waypoints: [
      { id: 1, points: [[-15, -16], [-12, -6], [-4, -15], [-11, -1]].map(point) },
      { id: 2, points: [[15, -16], [12, -6], [4, -15], [11, -1]].map(point) },
      { id: 3, points: [[-12, 14], [0, 18], [12, 14], [0, 8]].map(point) },
    ],
    soft: [],
  })

  perimeter(map)
  paving(map, [-8, 0, 8])

  // Mud houses on the four corners and at the north end.
  map.add('suburban', 'building-type-a', -24, -24, 8, { rotY: 0 })
  map.add('suburban', 'building-type-k', 24, -24, 8, { rotY: 0 })
  map.add('suburban', 'building-type-b', -24, 24, 8, { rotY: Math.PI })
  map.add('suburban', 'building-type-g', 24, 24, 8, { rotY: Math.PI })
  map.add('suburban', 'building-type-c', 0, -27, 8, { rotY: 0 })

  // Low courtyard walls making the narrow lanes.
  for (const [x, z, rot] of [
    [-14, -10, 0], [-14, 10, 0], [14, -10, 0], [14, 10, 0],
    [-6, -18, QUARTER], [6, -18, QUARTER], [-6, 18, QUARTER], [6, 18, QUARTER],
  ]) map.add('prototype', 'wall-low', x, z, 3.4, { rotY: rot })

  // The majlis tent and the fire pit in the middle.
  map.add('survival', 'tent-canvas', 0, -9, 14, { rotY: 0 })
  map.add('survival', 'campfire-pit', 0, 0, 3, { solid: false })
  map.add('survival', 'tent', 0, 13, 11, { rotY: 0 })

  // Containers (trailers) at the two sides.
  map.add('structures', 'container-red', -18, 0, 1, { rotY: QUARTER })
  map.add('structures', 'container-blue', 18, 0, 1, { rotY: QUARTER })

  // Crates, boxes, barrels and sandbags.
  for (const [x, z, rot, model] of [
    [-8, -2, 0.2, 'crate'], [8, 2, -0.2, 'crate-color'], [-8, 4, 0.1, 'crate'],
    [8, -4, -0.1, 'crate-color'], [0, -16, 0.1, 'crate'],
  ]) map.add('prototype', model, x, z, 2.6, { rotY: rot, reactive: 'crate', hp: 70 })
  for (const [x, z, rot] of [[7, -8, 0.2], [-7, 8, -0.2], [21, 10, 0.3], [-21, -10, -0.3]]) {
    map.add('survival', 'box-large', x, z, 5.2, { rotY: rot })
  }
  for (const [x, z] of [[-12, -16], [12, 16], [-12, 16], [12, -16]]) map.add('survival', 'barrel', x, z, 3.8)
  for (const [x, z, rot] of [[-2, -2, QUARTER], [2, 2, QUARTER]]) map.add('structures', 'sandbags', x, z, 1, { rotY: rot })
  map.add('cars', 'truck', -22, 8, 1.6, { rotY: 0.05 })
  map.add('cars', 'sedan', 22, -8, 1.6, { rotY: 3.1 })

  // Palms round the courtyard.
  for (const [x, z] of [[-19, -16], [19, -16], [-19, 16], [19, 16], [-15, 6], [15, -6]]) {
    map.add('suburban', 'tree-large', x, z, 9)
  }
  for (const [x, z] of [[-10, 24], [10, -24]]) map.add('nature', 'crops_dirtRow', x, z, 4, { solid: false })
  for (const [x, z, rot] of [[-10, -14, 0], [10, 14, Math.PI]]) map.add('roads', 'light-curved', x, z, 7.5, { rotY: rot })

  map.json.soft = [
    { kind: 'flag', x: -28, z: -6, rotY: 0.2, color: 'red' },
    { kind: 'pennants', x: 0, z: 20, rotY: 0, length: 10, height: 5 },
    { kind: 'swing', x: 10, z: 18, rotY: 0, height: 3.4 },
    { kind: 'ball', x: -6, z: 12, rotY: 0 },
  ]
  return map
}

// ── Casablanca — الرواق الأبيض ──────────────────────────────────────────────
function casablanca() {
  const map = createLayout('casablanca', {
    playerSpawn: { x: 0, y: 0.5, z: 24 },
    enemies: [
      { x: -15, y: 0.5, z: -16, rotY: 0.8, patrolId: 1 },
      { x: 15, y: 0.5, z: -16, rotY: -0.8, patrolId: 2 },
      { x: 0, y: 0.5, z: -18, rotY: 3.14, territoryRadius: 7 },
      { x: -20, y: 0.5, z: 4, rotY: 1.5, patrolId: 1 },
      { x: 20, y: 0.5, z: 4, rotY: -1.5, patrolId: 2 },
      { x: 0, y: 0.5, z: -10.5, rotY: 0, territoryRadius: 8 },
      { x: -9, y: 0.5, z: 12, rotY: 0.6, patrolId: 3 },
      { x: 9, y: 0.5, z: 12, rotY: -0.6, patrolId: 3 },
    ],
    waypoints: [
      { id: 1, points: [[-15, -16], [-20, -8], [-17, 10], [-10, -8]].map(point) },
      { id: 2, points: [[15, -16], [20, -8], [17, 10], [10, -8]].map(point) },
      { id: 3, points: [[-9, 12], [0, 16], [9, 12], [0, 10]].map(point) },
    ],
    soft: [],
  })

  perimeter(map)
  paving(map, [-16, -8, 0, 8, 16])

  // The white arcades either side of the street, open in the middle.
  for (const x of [-12, 12]) {
    for (const z of [-22, -18, -14, -10, 10, 14, 18, 22]) {
      const model = z % 8 === 0 ? 'wall-window-medium' : 'wall'
      map.add('prototype', model, x, z, 4, { rotY: 0 })
    }
  }

  // The round souq: four blue containers facing inward on the four sides.
  map.add('structures', 'container-blue', 0, -7.5, 1, { rotY: 0 })
  map.add('structures', 'container-blue', 0, 7.5, 1, { rotY: 0 })
  map.add('structures', 'container-blue', -7.5, 0, 1, { rotY: QUARTER })
  map.add('structures', 'container-blue', 7.5, 0, 1, { rotY: QUARTER })
  map.add('structures', 'container-red', 0, -13.5, 1, { rotY: 0 })
  map.add('structures', 'container-red', 0, 13.5, 1, { rotY: 0 })

  // White houses behind the arcades.
  map.add('suburban', 'building-type-e', -24, -24, 8, { rotY: 0 })
  map.add('suburban', 'building-type-c', 24, -24, 8, { rotY: 0 })
  map.add('suburban', 'building-type-a', -24, 24, 8, { rotY: Math.PI })
  map.add('suburban', 'building-type-k', 24, 24, 8, { rotY: Math.PI })
  map.add('suburban', 'building-type-g', 0, -27, 8, { rotY: 0 })

  // Low walls closing the ends of the arcades, canvas stalls inside.
  for (const [x, z, rot] of [[-12, 0, 0], [12, 0, 0]]) map.add('prototype', 'wall-low', x, z, 3.4, { rotY: rot })
  for (const [x, z, rot] of [[-7.5, -17, 0.1], [7.5, -17, -0.1], [-7.5, 18, 0.1], [7.5, 18, -0.1]]) {
    map.add('survival', 'tent-canvas', x, z, 7.5, { rotY: rot })
  }

  // Crates, boxes, barrels, sandbags.
  for (const [x, z, rot, model] of [
    [-4, -4, 0.2, 'crate'], [4, 4, -0.2, 'crate-color'], [-4, 4, 0.1, 'crate'],
    [4, -4, -0.1, 'crate-color'], [0, 19, 0.1, 'crate'], [-20, 8, 0.3, 'crate'],
  ]) map.add('prototype', model, x, z, 2.6, { rotY: rot, reactive: 'crate', hp: 70 })
  for (const [x, z, rot] of [[-2, -11, 0.2], [2, 11, -0.2], [-20, -10, 0.4], [20, 12, -0.4]]) {
    map.add('survival', 'box', x, z, 5.2, { rotY: rot })
  }
  for (const [x, z] of [[-18, -2], [18, 2], [-14, 20], [14, 20]]) map.add('survival', 'barrel', x, z, 3.8)
  for (const [x, z, rot] of [[-6, 10, QUARTER], [6, -10, QUARTER]]) map.add('structures', 'sandbags', x, z, 1, { rotY: rot })
  map.add('cars', 'van', -22, 2, 1.6, { rotY: 1.55 })
  map.add('cars', 'sedan', 22, -6, 1.6, { rotY: 3.1 })

  // Plants and street lights.
  for (const [x, z] of [[-17, 17], [17, -17], [-8, -22], [8, 22]]) map.add('nature', 'plant_bushLarge', x, z, 4.5)
  for (const [x, z] of [[-18, -14], [18, 14]]) map.add('suburban', 'tree-small', x, z, 8)
  for (const [x, z, rot] of [[-8, -6, 0], [8, 6, Math.PI]]) map.add('roads', 'light-curved', x, z, 7.5, { rotY: rot })

  map.json.soft = [
    { kind: 'washing', x: -12, z: -20, rotY: QUARTER, length: 6, height: 4.6 },
    { kind: 'washing', x: 12, z: 20, rotY: QUARTER, length: 6, height: 4.6 },
    { kind: 'washing', x: 0, z: 16.5, rotY: 0, length: 9, height: 5 },
    { kind: 'flag', x: -28, z: -20, rotY: 0.2, color: 'blue' },
    { kind: 'flag', x: 28, z: 20, rotY: 3.2, color: 'red' },
    { kind: 'tyre', x: -16, z: 16, rotY: 0 },
  ]
  return map
}

// ── Check and write all five ────────────────────────────────────────────────

const MAPS = { damascus, amman, cairo, riyadh, casablanca }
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
    ...(json.enemies ?? []).map((e, i) => [`enemy ${i + 1}`, e]),
    ...(json.waypoints ?? []).flatMap((route) => route.points.map((p, i) => [`route ${route.id} point ${i + 1}`, p])),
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

  console.log(`${id}: ${json.props.length} props, ${(json.soft ?? []).length} soft, ${overlaps.length} overlaps, ${(json.enemies ?? []).length} enemies`)
  if (!failed && !checkOnly) {
    fs.writeFileSync(path.join(OUT_DIR, `${id}.layout.json`), JSON.stringify(json) + '\n')
  }
}
if (failed) process.exitCode = 1
