import {
  CanvasTexture, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, SphereGeometry, TorusGeometry, Vector3,
  type Material, type Object3D, type SkinnedMesh,
} from 'three'
import { findBoneByAnySuffix } from './rigHelpers'

/**
 * Local outfits for the soldiers: each recolours the uniform and, for the head
 * cloths, ties a keffiyeh or a white ghutra to the head bone so it follows the
 * animations. Nothing is downloaded: the cloth and its pattern are made here.
 */
export type SkinId = 'default' | 'keffiyeh' | 'thobe' | 'jacket'

export interface SkinDefinition {
  id: SkinId
  label: string
}

export const SKINS: SkinDefinition[] = [
  { id: 'default', label: 'Default' },
  { id: 'keffiyeh', label: 'Keffiyeh' },
  { id: 'thobe', label: 'Thobe' },
  { id: 'jacket', label: 'Jacket' },
]

export const DEFAULT_SKIN_ID: SkinId = 'default'

export const isSkinId = (value: unknown): value is SkinId => SKINS.some(({ id }) => id === value)

export const normalizeSkinId = (value: unknown): SkinId => (isSkinId(value) ? value : DEFAULT_SKIN_ID)

const STORAGE_KEY = 'fppandtpp:skin'

export function loadStoredSkin(): SkinId {
  try {
    return normalizeSkinId(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    return DEFAULT_SKIN_ID
  }
}

export function saveStoredSkin(skin: SkinId) {
  try {
    window.localStorage.setItem(STORAGE_KEY, normalizeSkinId(skin))
  } catch {
    // Private browsing: the outfit still applies until the page closes.
  }
}

interface SkinLook {
  /** Multiplied with the uniform's colour. */
  tint: number
  head?: 'keffiyeh' | 'ghutra'
}

const LOOKS: Record<SkinId, SkinLook> = {
  default: { tint: 0xffffff },
  keffiyeh: { tint: 0x8d8f70, head: 'keffiyeh' },
  thobe: { tint: 0xf2efe6, head: 'ghutra' },
  jacket: { tint: 0x39414f },
}

const CLOTH_NAME = 'skin-head-cloth'

const clothTextures = new Map<string, CanvasTexture>()

/** Red and white chequered keffiyeh, or a plain white ghutra. Made once. */
function clothTexture(kind: 'keffiyeh' | 'ghutra'): CanvasTexture {
  let texture = clothTextures.get(kind)
  if (texture) return texture
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = kind === 'ghutra' ? '#f4f1e8' : '#efe7d2'
  ctx.fillRect(0, 0, size, size)
  if (kind === 'keffiyeh') {
    ctx.fillStyle = '#b3392e'
    for (let i = 0; i < size; i += 16) {
      ctx.fillRect(i, 0, 8, size)
      ctx.fillRect(0, i, size, 8)
    }
    ctx.fillStyle = '#efe7d2'
    for (let i = 8; i < size; i += 16) for (let j = 8; j < size; j += 16) ctx.fillRect(i, j, 8, 8)
  }
  texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.repeat.set(3, 2)
  clothTextures.set(kind, texture)
  return texture
}

/** The dome of cloth over the head, with its black band (the agal). */
function headCloth(kind: 'keffiyeh' | 'ghutra'): Group {
  const group = new Group()
  group.name = CLOTH_NAME
  const cloth = new MeshStandardMaterial({
    map: clothTexture(kind),
    roughness: 0.92,
    metalness: 0,
    side: DoubleSide,
  })
  const dome = new Mesh(new SphereGeometry(0.132, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), cloth)
  dome.position.y = -0.01
  group.add(dome)
  const band = new Mesh(
    new TorusGeometry(0.128, 0.018, 8, 24),
    new MeshStandardMaterial({ color: 0x151515, roughness: 0.8, metalness: 0 }),
  )
  band.rotation.x = Math.PI / 2
  band.position.y = -0.038
  group.add(band)
  group.traverse((node) => {
    const mesh = node as Mesh
    if (mesh.isMesh) {
      mesh.castShadow = true
      mesh.receiveShadow = true
    }
  })
  return group
}

const _tint = new Color()
const _headWorld = new Vector3()
const _target = new Vector3()

/**
 * Put `skin` on a soldier rig. Safe to call again on the same rig: each mesh
 * keeps its own material and its original colour, so the tint is applied from
 * the original every time instead of piling up.
 */
export function applySkin(root: Object3D, skin: SkinId) {
  const look = LOOKS[skin] ?? LOOKS.default
  _tint.set(look.tint)

  root.traverse((node) => {
    const mesh = node as SkinnedMesh
    if (!mesh.isMesh) return
    const paint = (material: Material): Material => {
      const standard = material as MeshStandardMaterial
      if (!standard || !standard.isMeshStandardMaterial) return material
      // A roster outfit owns its cloth: the plain skin must not tint it.
      if (standard.userData?.rosterOwned) return material
      let own = standard
      if (!own.userData.skinOwned) {
        own = standard.clone()
        own.userData.skinOwned = true
        own.userData.skinBase = own.color.clone()
      }
      const base = own.userData.skinBase as Color
      own.color.copy(base).multiply(_tint)
      return own
    }
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(paint) : paint(mesh.material)
  })

  const head = findBoneByAnySuffix(root, ['Head', 'mixamorigHead'])
  if (!head) return
  for (const child of [...head.children]) if (child.name === CLOTH_NAME) head.remove(child)
  if (!look.head) return
  root.updateMatrixWorld(true)
  const worldScale = head.getWorldScale(new Vector3())
  const scale = 1 / Math.max(0.00001, Math.abs(worldScale.x))
  const cloth = headCloth(look.head)
  head.getWorldPosition(_headWorld)
  _target.copy(_headWorld).add(new Vector3(0, 0.082, 0.01))
  head.worldToLocal(_target)
  cloth.position.copy(_target)
  cloth.scale.setScalar(scale)
  head.add(cloth)
}

/** Re-outfit the soldier standing in the game right now (menu preview behind it). */
export function reskinGameCharacter(skin: SkinId) {
  const game = (window as unknown as { __game?: { character?: { object?: Object3D } } }).__game
  const model = game?.character?.object?.children?.[0]
  if (model) applySkin(model, skin)
}
