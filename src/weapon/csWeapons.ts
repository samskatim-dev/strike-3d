// STRIKE 3D — the Counter-Strike style shop: what each side may buy, for how
// much, what a kill with it pays, and which of the game's guns it uses.
// Numbers are CS2 Competitive / Premier values (see docs/CS-STUDY.md, sources).
import type { WeaponId } from './WeaponData'
import type { ThrowableId } from './throwables'

export type CsSide = 'T' | 'CT' | 'both'
export type CsSlot = 'primary' | 'secondary' | 'grenade' | 'kit'

export interface CsItem {
  id: string
  name: string
  side: CsSide
  slot: CsSlot
  price: number
  /** What killing an enemy with it pays (CS kill award). */
  killReward: number
  weapon?: WeaponId
  throwable?: ThrowableId
  /** CS2 damage per bullet, close range, no armor (shown in the buy menu / docs). */
  damage?: number
  /** CS2 armor penetration, 0..1. */
  armorPen?: number
  /** Magazine, for the buy menu line. */
  mag?: number
}

const item = (i: CsItem): CsItem => i

export const CS_ITEMS: readonly CsItem[] = [
  // ── Pistols ────────────────────────────────────────────────────────────────
  item({ id: 'glock', name: 'Glock-18', side: 'T', slot: 'secondary', price: 200, killReward: 300, weapon: 'glock', damage: 30, armorPen: 0.47, mag: 20 }),
  item({ id: 'usp', name: 'USP-S', side: 'CT', slot: 'secondary', price: 200, killReward: 300, weapon: 'usp', damage: 35, armorPen: 0.505, mag: 12 }),
  item({ id: 'deagle', name: 'Desert Eagle', side: 'both', slot: 'secondary', price: 700, killReward: 300, weapon: 'deagle', damage: 53, armorPen: 0.932, mag: 7 }),
  // ── SMGs ───────────────────────────────────────────────────────────────────
  item({ id: 'mp5', name: 'MP5-SD', side: 'both', slot: 'primary', price: 1400, killReward: 600, weapon: 'mp5', damage: 28, armorPen: 0.625, mag: 30 }),
  item({ id: 'p90', name: 'P90', side: 'both', slot: 'primary', price: 2350, killReward: 300, weapon: 'p90', damage: 26, armorPen: 0.69, mag: 50 }),
  // ── Rifles ─────────────────────────────────────────────────────────────────
  item({ id: 'ak47', name: 'AK-47', side: 'T', slot: 'primary', price: 2700, killReward: 300, weapon: 'ak47', damage: 36, armorPen: 0.775, mag: 30 }),
  item({ id: 'm4a4', name: 'M4A4', side: 'CT', slot: 'primary', price: 2900, killReward: 300, weapon: 'm4a4', damage: 33, armorPen: 0.7, mag: 30 }),
  item({ id: 'sg553', name: 'SG 553', side: 'T', slot: 'primary', price: 3000, killReward: 300, weapon: 'sg553', damage: 30, armorPen: 1, mag: 30 }),
  item({ id: 'aug', name: 'AUG', side: 'CT', slot: 'primary', price: 3300, killReward: 300, weapon: 'aug', damage: 28, armorPen: 0.9, mag: 30 }),
  item({ id: 'ssg08', name: 'SSG 08', side: 'both', slot: 'primary', price: 1700, killReward: 300, weapon: 'ssg08', damage: 88, armorPen: 0.85, mag: 10 }),
  item({ id: 'awp', name: 'AWP', side: 'both', slot: 'primary', price: 4750, killReward: 100, weapon: 'awp', damage: 115, armorPen: 0.975, mag: 5 }),
  // ── Shotgun & machine gun ──────────────────────────────────────────────────
  item({ id: 'nova', name: 'Nova', side: 'both', slot: 'primary', price: 1050, killReward: 900, weapon: 'nova', damage: 26, armorPen: 0.5, mag: 8 }),
  item({ id: 'm249', name: 'M249', side: 'both', slot: 'primary', price: 5200, killReward: 300, weapon: 'm249', damage: 32, armorPen: 0.8, mag: 100 }),
  // ── Grenades ───────────────────────────────────────────────────────────────
  item({ id: 'he', name: 'HE Grenade', side: 'both', slot: 'grenade', price: 300, killReward: 300, throwable: 'grenade' }),
  item({ id: 'flash', name: 'Flashbang', side: 'both', slot: 'grenade', price: 200, killReward: 300, throwable: 'flash' }),
  item({ id: 'smoke', name: 'Smoke Grenade', side: 'both', slot: 'grenade', price: 300, killReward: 300, throwable: 'smoke' }),
  item({ id: 'molotov', name: 'Molotov', side: 'T', slot: 'grenade', price: 400, killReward: 300, throwable: 'molotov' }),
  item({ id: 'incendiary', name: 'Incendiary Grenade', side: 'CT', slot: 'grenade', price: 500, killReward: 300, throwable: 'molotov' }),
  // ── Defuse kit (CT only) ───────────────────────────────────────────────────
  item({ id: 'kit', name: 'Defuse Kit', side: 'CT', slot: 'kit', price: 400, killReward: 0 }),
]

export const csItem = (id: string): CsItem | undefined => CS_ITEMS.find((other) => other.id === id)

/** Everything one side can buy. */
export const csItemsFor = (side: 'T' | 'CT'): CsItem[] => CS_ITEMS.filter((other) => other.side === side || other.side === 'both')

/** What a kill with this gun pays. */
export function killRewardFor(weapon: WeaponId | null): number {
  if (!weapon) return 300
  const found = CS_ITEMS.find((other) => other.weapon === weapon)
  return found ? found.killReward : 300
}

/** The CS default pistol of a side (pistol round). */
export const defaultPistol = (side: 'T' | 'CT'): WeaponId => (side === 'T' ? 'glock' : 'usp')
