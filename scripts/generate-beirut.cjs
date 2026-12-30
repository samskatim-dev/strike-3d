#!/usr/bin/env node
/**
 * STRIKE 3D — builds the Beirut map layout (`public/assets/maps/beirut.layout.json`).
 *
 *   node scripts/generate-beirut.cjs           write the layout
 *   node scripts/generate-beirut.cjs --check   only check it (no overlaps, free spawns)
 *
 * Reads the real Kenney model sizes, so every prop sits where it looks like it
 * sits, and fails if two solid props overlap or a spawn is inside a wall.
 */
const fs = require('fs')
const path = require('path')

const ASSETS = path.join(__dirname, '..', 'public', 'assets')
const OUT = path.join(ASSETS, 'maps', 'beirut.layout.json')
const QUARTER = Math.PI / 2
const HALF = 32
const TILE_Y = -0.05

// ── Model sizes (same reading as scripts/generate-layouts.cjs) ──────────────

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
      const half = [((max[0] - min[0]) / 2) * scale, ((max[2] - min[2]) / 2) * scale]
      solids.push({ name: `${model} (${x}, ${z})`, x, z, half, rotY })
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

/** True if (x, z) is inside a solid prop, with `margin` metres to spare. */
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

// ── Beirut ──────────────────────────────────────────────────────────────────

function beirut() {
  const map = createLayout('beirut', {
    playerSpawn: { x: -13.5, y: 0.5, z: 18 },
    enemies: [
      { x: 11.5, y: 0.5, z: -16, rotY: 0.8, patrolId: 1 },
      { x: -13, y: 0.5, z: -13, rotY: 1.6, patrolId: 2 },
      { x: 14, y: 0.5, z: 13, rotY: -2.2, patrolId: 3 },
      { x: 0, y: 0.5, z: 4, rotY: 3.1, territoryRadius: 10 },
      { x: 0, y: 0.5, z: -9, rotY: 0, territoryRadius: 10 },
      { x: 22, y: 0.5, z: 0, rotY: 1.6, territoryRadius: 9 },
      { x: -22, y: 0.5, z: 0, rotY: 1.6, territoryRadius: 9 },
      { x: 11, y: 0.5, z: 14.5, rotY: -1.5, territoryRadius: 8 },
    ],
    waypoints: [
      { id: 1, points: [[11.5, -16], [11, -5], [2, -12], [-10, -13]].map(point) },
      { id: 2, points: [[-13, -13], [-12, -2], [-2, -11], [9, -13.5]].map(point) },
      { id: 3, points: [[14, 15], [11, 5], [2, 13], [-8, 14.5]].map(point) },
    ],
    soft: [],
  })

  // Perimeter wall: 4 m panels all the way round.
  for (let at = -HALF + 2; at <= HALF - 2; at += 4) {
    map.add('prototype', 'wall', at, -HALF, 4, { rotY: QUARTER, solid: false })
    map.add('prototype', 'wall', at, HALF, 4, { rotY: QUARTER, solid: false })
    map.add('prototype', 'wall', -HALF, at, 4, { solid: false })
    map.add('prototype', 'wall', HALF, at, 4, { solid: false })
  }
  // A few windows so the wall reads as houses around the square.
  for (const at of [-22, -6, 6, 22]) {
    map.add('prototype', 'wall-window-small', at, -HALF, 4, { rotY: QUARTER, solid: false })
    map.add('prototype', 'wall-window-small', at, HALF, 4, { rotY: QUARTER, solid: false })
  }

  // Paved square in the middle.
  for (const x of [-8, 0, 8]) {
    for (const z of [-8, 0, 8]) map.add('roads', 'tile-low', x, z, 8, { y: TILE_Y, solid: false })
  }

  // City blocks: four corner houses and two mid houses, doors facing the square.
  map.add('suburban', 'building-type-e', -24, -22, 8, { rotY: 0 })
  map.add('suburban', 'building-type-c', 24, -22, 8, { rotY: 0 })
  map.add('suburban', 'building-type-g', -24, 22, 8, { rotY: Math.PI })
  map.add('suburban', 'building-type-a', 24, 22, 8, { rotY: Math.PI })
  map.add('suburban', 'building-type-k', 0, -25, 8, { rotY: 0 })
  map.add('suburban', 'building-type-i', 0, 25, 8, { rotY: 0 })

  // Balconies of wood against two houses (platforms to climb on).
  map.add('structures', 'platform-wood', 15, -20, 1, { rotY: 0 })
  map.add('structures', 'ramp-wood', 10, -20, 1, { rotY: -QUARTER })
  map.add('structures', 'stairs-metal', 17.5, 24, 1, { rotY: 0 })

  // Containers: the square's main cover, in a broken cross.
  map.add('structures', 'container-red', -3.5, -2.5, 1, { rotY: 0 })
  map.add('structures', 'container-blue', 4.5, 2.5, 1, { rotY: QUARTER })
  map.add('structures', 'container-red', 16.5, -10.5, 1, { rotY: QUARTER })
  map.add('structures', 'container-blue', -17, 10, 1, { rotY: 0 })

  // Sandbags: low lines that hide a crouching player.
  for (const [x, z, rot] of [
    [-9.4, -10, 0], [-12, -10, 0], [9.5, 9.8, QUARTER], [9.5, 12.4, QUARTER],
    [-24, 2, QUARTER], [24, -2, QUARTER], [0, 18.5, 0],
  ]) map.add('structures', 'sandbags', x, z, 1, { rotY: rot })

  // Low walls along the two side lanes.
  for (const [x, z, rot] of [
    [-15.5, -8, 0], [-15.5, 6, 0], [15.5, -6, 0], [15.5, 8, 0],
    [-8, -16.5, QUARTER], [7, 16.5, QUARTER],
  ]) map.add('prototype', 'wall-low', x, z, 2.6, { rotY: rot })

  // Wooden crates (breakable) and steel boxes.
  for (const [x, z, rot, model] of [
    [0, 5.5, 0.2, 'crate'], [-5.5, 6.5, 0.5, 'crate-color'], [7.5, -6, -0.3, 'crate'],
    [-7.5, -6.5, 0.1, 'crate-color'], [11.5, 0.5, 0.4, 'crate'], [-11.5, -0.5, -0.2, 'crate-color'],
    [22, 8, 0.3, 'crate'], [-22, -8, -0.4, 'crate'], [5.5, -17, 0.1, 'crate'],
  ]) map.add('prototype', model, x, z, 2.6, { rotY: rot, reactive: 'crate', hp: 70 })
  for (const [x, z, rot] of [[-2, 8.5, 0.3], [9, 4, 0.7], [-9, 2.5, -0.5]]) {
    map.add('survival', 'box', x, z, 5.2, { rotY: rot })
  }
  map.add('survival', 'box-large', 20, 14.5, 5.2, { rotY: 0.2 })
  map.add('survival', 'box-large', -20, -14.5, 5.2, { rotY: -0.1 })

  // Barrels: red ones blow up.
  for (const [x, z] of [[-6, -12], [12.5, 6.5], [-21.5, 7], [19, -9], [6, 20]]) {
    map.add('survival', 'barrel', x, z, 3.8)
  }
  for (const [x, z, rot] of [[-12.5, -6.5, 0.4], [11.5, 9.5, 1.1], [0, -16, 0.2]]) {
    map.add('industrial', 'detail-tank', x, z, 3.1, { rotY: rot, reactive: 'barrel', hp: 120 })
  }

  // Abandoned cars in the lanes (drawn as covered cars on realistic maps).
  map.add('cars', 'sedan', -12, 14.5, 1.6, { rotY: 0.1 })
  map.add('cars', 'truck', 12.5, -13, 1.6, { rotY: -0.15 })
  map.add('cars', 'hatchback-sports', 24, 4, 1.6, { rotY: 1.6 })
  map.add('cars', 'van', -24, -4, 1.6, { rotY: 1.5 })

  // Street lights around the square.
  for (const [x, z, rot] of [[-14.5, -15, 0], [12.5, -7, QUARTER], [15.5, 13, Math.PI], [-10.5, 7.5, -QUARTER]]) {
    map.add('roads', 'light-curved', x, z, 7.5, { rotY: rot })
  }

  // Trees and bushes in the corners of the square.
  for (const [x, z, model] of [[-16, -15.5, 'tree-large'], [16, 15.5, 'tree-large'], [16, -15, 'tree-large'], [-16, 16, 'tree-large']]) {
    map.add('suburban', model, x, z, 8)
  }
  for (const [x, z] of [[-10.5, 9], [10.5, -9.5], [19.5, 1.8], [-19.5, -2]]) {
    map.add('nature', 'plant_bush', x, z, 4.5)
  }

  // Tyres and cones for clutter (not solid).
  for (const [x, z] of [[-4.5, 11], [13.5, -8], [-17, 4]]) map.add('cars', 'debris-tire', x, z, 1.6, { solid: false })
  for (const [x, z] of [[8.5, -15], [-8.5, 15]]) map.add('roads', 'construction-cone', x, z, 7, { solid: false })

  // Flags, washing lines and tyres hanging in the alleys.
  map.json.soft = [
    { kind: 'flag', x: -25, z: -12, rotY: 0.2, color: 'red' },
    { kind: 'flag', x: 25, z: 12, rotY: 3.3, color: 'blue' },
    { kind: 'washing', x: -13, z: -17, rotY: 0, length: 7, height: 5.5 },
    { kind: 'washing', x: 13, z: 17, rotY: 0, length: 7, height: 5.5 },
    { kind: 'pennants', x: 0, z: -15.5, rotY: 0, length: 9, height: 5 },
    { kind: 'net', x: 21, z: -14.5, rotY: 0, size: [5, 4] },
    { kind: 'tyre', x: 18.5, z: 18.5, rotY: 0 },
    { kind: 'ball', x: -6, z: 15.5, rotY: 0 },
  ]

  return map
}

const map = beirut()
const { json } = map
const overlaps = findOverlaps(map.solids)
for (const overlap of overlaps) console.error(`beirut: ${overlap}`)
if (overlaps.length) process.exitCode = 1

// Spawns and routes must be on free ground, inside the walls.
const spots = [
  ['playerSpawn', json.playerSpawn],
  ...json.enemies.map((e, i) => [`enemy ${i + 1}`, e]),
  ...json.waypoints.flatMap((route) => route.points.map((p, i) => [`route ${route.id} point ${i + 1}`, p])),
]
for (const [name, spot] of spots) {
  if (Math.abs(spot.x) > HALF - 1.5 || Math.abs(spot.z) > HALF - 1.5) {
    console.error(`beirut: ${name} is outside the wall (${spot.x}, ${spot.z})`)
    process.exitCode = 1
  }
  const hit = insideSolid(map.solids, spot.x, spot.z, 0.7)
  if (hit) {
    console.error(`beirut: ${name} (${spot.x}, ${spot.z}) is inside ${hit.name}`)
    process.exitCode = 1
  }
}

if (!process.exitCode && !process.argv.includes('--check')) {
  fs.writeFileSync(OUT, JSON.stringify(json) + '\n')
  console.log(`beirut: wrote ${path.relative(process.cwd(), OUT)}`)
}
console.log(`beirut: ${json.props.length} props, ${json.soft.length} soft, ${overlaps.length} overlaps, ${json.enemies.length} enemies`)
