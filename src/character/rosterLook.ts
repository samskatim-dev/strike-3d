/**
 * STRIKE 3D — puts a roster character's local outfit on a soldier rig: a dyed
 * cloth body (kept normal map so the folds stay), a head cloth tied to the head
 * bone (shemagh, white ghutra with an agal, red tarboosh, djellaba hood) and,
 * for the Gulf fighter, a black bisht over the shoulders. Everything is made
 * here from canvas textures; nothing is downloaded.
 */
import {
  CanvasTexture, CylinderGeometry, DoubleSide, Group, Matrix4, Mesh, MeshStandardMaterial,
  Quaternion, RepeatWrapping, SRGBColorSpace, SphereGeometry, TorusGeometry, Vector3,
  type Object3D, type SkinnedMesh,
} from 'three'
import { findBoneByAnySuffix } from './rigHelpers'
import { getRosterDef, type RosterDef, type RosterId, type RosterLook } from './roster'

/** The same node name the old skins use, so only one head cloth ever sits on a head. */
const HEAD_NODE = 'skin-head-cloth'
const CLOAK_NODE = 'roster-cloak'

const bodyMaterials = new Map<string, MeshStandardMaterial>()
const accessoryMaterials = new Map<string, MeshStandardMaterial>()
const textures = new Map<string, CanvasTexture>()

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  return [canvas, canvas.getContext('2d')!]
}

/** Soft fabric: the colour, its pattern, a little weave and grain. */
function clothTexture(key: string, base: string, alt: string, pattern: RosterLook['pattern'], repeat = 1): CanvasTexture {
  const cacheKey = `${key}:${repeat}`
  const cached = textures.get(cacheKey)
  if (cached) return cached
  const size = 128
  const [canvas, ctx] = makeCanvas(size)
  ctx.fillStyle = base
  ctx.fillRect(0, 0, size, size)
  if (pattern === 'camo') {
    ctx.fillStyle = alt
    let seed = 7
    const rnd = () => {
      seed = (seed * 9301 + 49297) % 233280
      return seed / 233280
    }
    for (let i = 0; i < 22; i++) {
      ctx.globalAlpha = 0.55 + rnd() * 0.35
      ctx.beginPath()
      ctx.ellipse(rnd() * size, rnd() * size, 8 + rnd() * 18, 5 + rnd() * 12, rnd() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  } else if (pattern === 'stripes') {
    ctx.fillStyle = alt
    for (let y = 0; y < size; y += 16) ctx.fillRect(0, y, size, 4)
  }
  // Weave: faint shading lines, and a light grain on top.
  for (let i = 0; i < size; i += 3) {
    ctx.fillStyle = 'rgba(255,255,255,0.045)'
    ctx.fillRect(0, i, size, 1)
    ctx.fillStyle = 'rgba(0,0,0,0.055)'
    ctx.fillRect(i, 0, 1, size)
  }
  ctx.globalAlpha = 0.08
  ctx.fillStyle = '#000'
  for (let i = 0; i < 260; i++) {
    const x = (i * 61) % size
    const y = (i * 37 + (i % 5) * 11) % size
    ctx.fillRect(x, y, 1, 1)
  }
  ctx.globalAlpha = 1
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.repeat.set(repeat, repeat)
  textures.set(cacheKey, texture)
  return texture
}

/** Checked keffiyeh (red or green on cream) or a plain white ghutra. */
function headClothTexture(kind: 'keffiyeh-red' | 'keffiyeh-green' | 'ghutra'): CanvasTexture {
  const key = `head:${kind}`
  const cached = textures.get(key)
  if (cached) return cached
  const size = 64
  const [canvas, ctx] = makeCanvas(size)
  ctx.fillStyle = kind === 'ghutra' ? '#f4f1e8' : '#efe7d2'
  ctx.fillRect(0, 0, size, size)
  if (kind !== 'ghutra') {
    ctx.fillStyle = kind === 'keffiyeh-red' ? '#b3392e' : '#2f6b45'
    for (let i = 0; i < size; i += 16) {
      ctx.fillRect(i, 0, 8, size)
      ctx.fillRect(0, i, size, 8)
    }
    ctx.fillStyle = '#efe7d2'
    for (let i = 8; i < size; i += 16) for (let j = 8; j < size; j += 16) ctx.fillRect(i, j, 8, 8)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.repeat.set(3, 2)
  textures.set(key, texture)
  return texture
}

function bodyMaterial(def: RosterDef, original: MeshStandardMaterial | null): MeshStandardMaterial {
  const cached = bodyMaterials.get(def.id)
  if (cached) return cached
  const map = clothTexture(`body:${def.id}`, def.look.cloth, def.look.clothAlt, def.look.pattern)
  const material = new MeshStandardMaterial({
    map,
    roughness: 0.88,
    metalness: 0.02,
    normalMap: original?.normalMap ?? null,
    roughnessMap: original?.roughnessMap ?? null,
  })
  if (original?.normalScale) material.normalScale.copy(original.normalScale)
  material.userData.rosterOwned = true
  bodyMaterials.set(def.id, material)
  return material
}

function accessoryMaterial(key: string, color: string, opts: { map?: CanvasTexture | null; roughness?: number; metalness?: number } = {}): MeshStandardMaterial {
  const cached = accessoryMaterials.get(key)
  if (cached) return cached
  const material = new MeshStandardMaterial({
    color,
    map: opts.map ?? null,
    roughness: opts.roughness ?? 0.9,
    metalness: opts.metalness ?? 0,
    side: DoubleSide,
  })
  material.userData.rosterOwned = true
  accessoryMaterials.set(key, material)
  return material
}

/** Cloth feet for the accessories: the same fabric as the body, tiled. */
function fabric(def: RosterDef): MeshStandardMaterial {
  return accessoryMaterial(
    `fabric:${def.id}`,
    '#ffffff',
    { map: clothTexture(def.id, def.look.cloth, def.look.clothAlt, def.look.pattern, 3) },
  )
}

function shade(mesh: Mesh) {
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/**
 * Put `group` on a bone, upright in the world as the rig stands now, at an
 * offset in metres from the bone. The bone's scale is cancelled so the pieces
 * keep their real size on every rig.
 */
function attachToBone(root: Object3D, boneNames: string[], group: Group, offset: Vector3) {
  const bone = findBoneByAnySuffix(root, boneNames)
  if (!bone) return
  root.updateMatrixWorld(true)
  const worldPos = bone.getWorldPosition(new Vector3()).add(offset)
  const boneScale = bone.getWorldScale(new Vector3())
  const scale = 1 / Math.max(1e-5, Math.abs(boneScale.x))
  const desired = new Matrix4().compose(worldPos, new Quaternion(), new Vector3(scale, scale, scale))
  const local = new Matrix4().copy(bone.matrixWorld).invert().multiply(desired)
  local.decompose(group.position, group.quaternion, group.scale)
  bone.add(group)
}

/** The cloth on the head: shemagh/ghutra with an agal, a red tarboosh, or a djellaba hood. */
function headPiece(def: RosterDef): Group {
  const group = new Group()
  group.name = HEAD_NODE
  const kind = def.look.headgear
  const offset = new Vector3(0, 0.082, 0.01)

  if (kind === 'tarboosh') {
    const felt = accessoryMaterial('tarboosh', '#8f1f22', { roughness: 0.82 })
    const body = shade(new Mesh(new CylinderGeometry(0.082, 0.094, 0.115, 24), felt))
    body.position.copy(offset).add(new Vector3(0, 0.045, 0))
    group.add(body)
    const dark = accessoryMaterial('tarboosh-tassel', '#17181a', { roughness: 0.9 })
    const cord = shade(new Mesh(new CylinderGeometry(0.0055, 0.0055, 0.07, 8), dark))
    cord.position.copy(offset).add(new Vector3(0.02, 0.13, 0))
    cord.rotation.z = 0.35
    group.add(cord)
    const tassel = shade(new Mesh(new SphereGeometry(0.018, 10, 8), dark))
    tassel.position.copy(offset).add(new Vector3(0.036, 0.105, 0))
    group.add(tassel)
    return group
  }

  if (kind === 'hood') {
    const cloth = fabric(def)
    const hood = shade(new Mesh(new SphereGeometry(0.15, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.72), cloth))
    hood.position.copy(offset).add(new Vector3(0, 0.012, -0.022))
    hood.scale.set(1.02, 1.1, 1.16)
    group.add(hood)
    const collar = shade(new Mesh(new TorusGeometry(0.118, 0.032, 10, 24), cloth))
    collar.rotation.x = Math.PI / 2
    collar.position.copy(offset).add(new Vector3(0, -0.07, 0))
    group.add(collar)
    return group
  }

  // Keffiyeh or ghutra: a dome of cloth and the black band (agal) on top.
  const cloth = accessoryMaterial(`head:${kind}`, '#ffffff', { map: headClothTexture(kind), roughness: 0.94 })
  const dome = shade(new Mesh(new SphereGeometry(0.134, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), cloth))
  dome.position.copy(offset).add(new Vector3(0, -0.012, 0))
  group.add(dome)
  const black = accessoryMaterial('agal', '#161616', { roughness: 0.85 })
  const band = shade(new Mesh(new TorusGeometry(0.131, kind === 'ghutra' ? 0.018 : 0.013, 8, 26), black))
  band.rotation.x = Math.PI / 2
  band.position.copy(offset).add(new Vector3(0, -0.045, 0))
  group.add(band)
  if (kind === 'ghutra') {
    const band2 = shade(new Mesh(new TorusGeometry(0.131, 0.014, 8, 26), black))
    band2.rotation.x = Math.PI / 2
    band2.position.copy(offset).add(new Vector3(0, -0.024, 0))
    group.add(band2)
  }
  return group
}

/** The black bisht with gold trim worn over the shoulders. */
function bisht(): Group {
  const group = new Group()
  group.name = CLOAK_NODE
  const shell = shade(new Mesh(
    new CylinderGeometry(0.17, 0.41, 1.02, 26, 1, true, Math.PI * 0.36, Math.PI * 1.28),
    accessoryMaterial('bisht', '#17181b', { roughness: 0.85 }),
  ))
  // The opening faces forward (+Z), the cloth hangs down the back and sides.
  shell.position.y = -0.02
  group.add(shell)
  const gold = accessoryMaterial('bisht-trim', '#c8a24a', { roughness: 0.45, metalness: 0.55 })
  const trim = shade(new Mesh(new TorusGeometry(0.172, 0.016, 8, 26, Math.PI * 1.28), gold))
  trim.rotation.x = Math.PI / 2
  trim.rotation.z = Math.PI * 0.14
  trim.position.y = 0.49
  group.add(trim)
  return group
}

function removeNamed(root: Object3D, name: string) {
  const found: Object3D[] = []
  root.traverse((node) => { if (node.name === name) found.push(node) })
  for (const node of found) node.removeFromParent()
}

/**
 * Dress a soldier rig in the roster character's outfit. Safe to call again:
 * the body material is swapped for the outfit's own and the pieces are put
 * back, so switching in the menu never piles clothes up.
 */
export function applyRosterLook(root: Object3D, rosterId: RosterId | string) {
  const def = getRosterDef(rosterId)
  // Only a real soldier rig has the head mesh; the primitive fallback is left alone.
  let realRig = false
  root.traverse((node) => {
    const mesh = node as SkinnedMesh
    if (mesh.isSkinnedMesh && node.name === 'head') realRig = true
  })
  if (!realRig) return
  root.traverse((node) => {
    const mesh = node as SkinnedMesh
    if (!mesh.isSkinnedMesh || mesh.name === 'head') return
    const first = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    // The first-person shadow copy and anything that is not the baked cloth material stays as it is.
    const original = first as MeshStandardMaterial | undefined
    if (!original || !original.isMeshStandardMaterial) return
    const mat = bodyMaterial(def, original)
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(() => mat) : mat
  })

  removeNamed(root, HEAD_NODE)
  removeNamed(root, CLOAK_NODE)
  const head = headPiece(def)
  attachToBone(root, ['Head', 'mixamorigHead'], head, new Vector3(0, 0, 0))
  if (def.look.cloak === 'bisht') {
    attachToBone(root, ['Spine2', 'mixamorigSpine2'], bisht(), new Vector3(0, -0.32, -0.02))
  }
}

/** Re-outfit the player's soldier standing in the game (after the menu changed it). */
export function rerosterGameCharacter(rosterId: RosterId | string) {
  const game = (window as unknown as { __game?: { character?: { object?: Object3D } } }).__game
  const model = game?.character?.object?.children?.[0]
  if (model) applyRosterLook(model, rosterId)
}
