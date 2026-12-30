/**
 * STRIKE 3D — the player's profile: coins earned in play, kills and headshots
 * for achievements, and which roster characters are unlocked. Kept in the
 * browser's localStorage, like the picked guns and the language. No real money
 * is involved anywhere: a locked character opens with coins earned by playing,
 * or with an achievement.
 */
import {
  DEFAULT_ROSTER_ID,
  getRosterDef,
  isRosterId,
  normalizeRosterId,
  ROSTER,
  type RosterDef,
  type RosterId,
  type RosterPerk,
} from '../character/roster'

const PROFILE_KEY = 'strike3d:profile'
const ROSTER_KEY = 'strike3d:roster'

/** Coins for one bot killed, and for a headshot kill. */
export const COINS_PER_KILL = 12
export const COINS_PER_HEADSHOT = 18

export interface PlayerProfile {
  coins: number
  kills: number
  headshots: number
  unlocked: RosterId[]
}

const EMPTY: PlayerProfile = { coins: 0, kills: 0, headshots: 0, unlocked: [] }

function readNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY)
    if (!raw) return { ...EMPTY, unlocked: [] }
    const data = JSON.parse(raw) as Partial<PlayerProfile> | null
    const list: unknown[] = data && Array.isArray(data.unlocked) ? data.unlocked : []
    const unlocked: RosterId[] = list.filter(isRosterId)
    return {
      coins: readNumber(data?.coins),
      kills: readNumber(data?.kills),
      headshots: readNumber(data?.headshots),
      unlocked: [...new Set(unlocked)],
    }
  } catch {
    return { ...EMPTY, unlocked: [] }
  }
}

export function saveProfile(profile: PlayerProfile) {
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile))
  } catch {
    // Private window: the coins still count until the page closes.
  }
}

/** The stat an achievement watches. */
function statOf(profile: PlayerProfile, def: RosterDef): number {
  const unlock = def.unlock
  if (unlock.kind !== 'achievement') return 0
  return unlock.stat === 'headshots' ? profile.headshots : profile.kills
}

export function isUnlocked(id: RosterId, profile: PlayerProfile = loadProfile()): boolean {
  const def = getRosterDef(id)
  if (def.unlock.kind === 'free') return true
  if (profile.unlocked.includes(id)) return true
  return def.unlock.kind === 'achievement' && statOf(profile, def) >= def.unlock.need
}

/** Opens every achievement character whose goal was reached; returns the new ones. */
function collectAchievements(profile: PlayerProfile): RosterId[] {
  const opened: RosterId[] = []
  for (const def of ROSTER) {
    if (def.unlock.kind !== 'achievement') continue
    if (profile.unlocked.includes(def.id)) continue
    if (statOf(profile, def) >= def.unlock.need) {
      profile.unlocked.push(def.id)
      opened.push(def.id)
    }
  }
  return opened
}

/** One bot killed by the player: adds coins, counts the kill, checks achievements. */
export function recordKill(headshot: boolean): { coins: number; unlocked: RosterId[] } {
  const profile = loadProfile()
  profile.kills += 1
  if (headshot) profile.headshots += 1
  profile.coins += headshot ? COINS_PER_HEADSHOT : COINS_PER_KILL
  const unlocked = collectAchievements(profile)
  saveProfile(profile)
  return { coins: profile.coins, unlocked }
}

/** Adds (or with a negative number takes) coins. Returns the new balance. */
export function addCoins(amount: number): number {
  const profile = loadProfile()
  profile.coins = Math.max(0, profile.coins + Math.floor(amount))
  saveProfile(profile)
  return profile.coins
}

/** Opens a character with earned coins. Returns true when it is unlocked now. */
export function unlockWithCoins(id: RosterId): boolean {
  const profile = loadProfile()
  if (isUnlocked(id, profile)) return true
  const def = getRosterDef(id)
  if (def.unlock.kind !== 'coins') return false
  if (profile.coins < def.unlock.cost) return false
  profile.coins -= def.unlock.cost
  profile.unlocked.push(id)
  saveProfile(profile)
  return true
}

export function loadStoredRoster(): RosterId {
  let id: RosterId = DEFAULT_ROSTER_ID
  try {
    const raw = window.localStorage.getItem(ROSTER_KEY)
    if (isRosterId(raw)) id = raw
  } catch {
    // Ignore storage failures.
  }
  return isUnlocked(id) ? id : DEFAULT_ROSTER_ID
}

export function saveStoredRoster(id: RosterId) {
  try {
    window.localStorage.setItem(ROSTER_KEY, normalizeRosterId(id))
  } catch {
    // Ignore storage failures.
  }
}

/** Pick a character (only one that is unlocked). Returns whether it took. */
export function selectRoster(id: RosterId): boolean {
  if (!isUnlocked(id)) return false
  saveStoredRoster(id)
  return true
}

const NEUTRAL_PERK: RosterPerk = {
  name: '', desc: '', speedMul: 1, recoilMul: 1, adsSpreadMul: 1, reloadMul: 1, healthMul: 1,
}

/** The perk of the character the player plays right now. */
export function activePerk(): RosterPerk {
  return getRosterDef(loadStoredRoster()).perk ?? NEUTRAL_PERK
}

/** Everything the HUD / the smoke test wants to know about the profile. */
export function profileSnapshot() {
  const profile = loadProfile()
  const roster = loadStoredRoster()
  return {
    coins: profile.coins,
    kills: profile.kills,
    headshots: profile.headshots,
    unlocked: profile.unlocked.slice(),
    roster,
    slots: ROSTER.map((def) => ({
      id: def.id,
      name: def.name,
      country: def.country,
      flag: def.flag,
      base: def.base,
      perk: def.perk.name,
      unlocked: isUnlocked(def.id, profile),
      selected: def.id === roster,
      unlock: def.unlock,
      cost: def.unlock.kind === 'coins' ? def.unlock.cost : 0,
    })),
  }
}

/** Clears the profile and the picked character (used by the smoke test only). */
export function resetProfile() {
  try {
    window.localStorage.removeItem(PROFILE_KEY)
    window.localStorage.removeItem(ROSTER_KEY)
  } catch {
    // Ignore storage failures.
  }
}
