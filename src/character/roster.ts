/**
 * STRIKE 3D — the Arab roster: five characters from five countries, each with
 * its own local outfit, a light perk and an unlock rule (free, coins or an
 * achievement). Pure data, no three.js: the menu, the bots, the perks and the
 * smoke test all read the same table. The English strings are the keys of the
 * Arabic dictionary (`i18n-ar-extra.ts`), so the game's language picks the
 * wording.
 */

export type RosterId = 'syrian' | 'lebanese' | 'saudi' | 'egyptian' | 'moroccan'

/** The three rigs the game ships; each character stands on one of them. */
export type RosterBase = 'scout' | 'breacher' | 'ranger'

export type HeadgearKind = 'keffiyeh-red' | 'keffiyeh-green' | 'ghutra' | 'tarboosh' | 'hood'

export type ClothPattern = 'plain' | 'camo' | 'stripes'

export interface RosterLook {
  /** Main cloth colour of the body, '#rrggbb'. */
  cloth: string
  /** Second colour for camo blotches or stripes. */
  clothAlt: string
  pattern: ClothPattern
  headgear: HeadgearKind
  /** An extra piece worn over the shoulders. */
  cloak?: 'bisht'
}

export interface RosterPerk {
  /** English key, in the dictionary. */
  name: string
  desc: string
  /** Multipliers on the player's numbers (1 = unchanged). */
  speedMul: number
  recoilMul: number
  adsSpreadMul: number
  reloadMul: number
  healthMul: number
}

export interface RosterDef {
  id: RosterId
  name: string
  country: string
  city: string
  flag: string
  base: RosterBase
  look: RosterLook
  perk: RosterPerk
  /** English key, in the dictionary. */
  desc: string
  unlock:
    | { kind: 'free' }
    | { kind: 'coins'; cost: number }
    | { kind: 'achievement'; stat: 'kills' | 'headshots'; need: number }
  /** Names its bots use on the battlefield (English keys, translated by the dictionary). */
  botNames: string[]
}

const PLAIN_PERK = { speedMul: 1, recoilMul: 1, adsSpreadMul: 1, reloadMul: 1, healthMul: 1 }

export const ROSTER: RosterDef[] = [
  {
    id: 'syrian',
    name: 'Khaled Al-Shami',
    country: 'Syria',
    city: 'Damascus',
    flag: '🇸🇾',
    base: 'ranger',
    look: { cloth: '#6d6b46', clothAlt: '#4c4d34', pattern: 'camo', headgear: 'keffiyeh-red' },
    perk: { ...PLAIN_PERK, name: 'Light feet', desc: 'Sprints 5% faster.', speedMul: 1.05 },
    desc: 'A Damascus street fighter in a red shemagh and an olive jacket, quick on his feet.',
    unlock: { kind: 'free' },
    botNames: ['Omar Al-Dimashqi', 'Yazan Al-Halabi', 'Nizar Al-Homsi', 'Sami Al-Shami'],
  },
  {
    id: 'lebanese',
    name: 'Jad Al-Beiruti',
    country: 'Lebanon',
    city: 'Beirut',
    flag: '🇱🇧',
    base: 'breacher',
    look: { cloth: '#33473a', clothAlt: '#243429', pattern: 'camo', headgear: 'keffiyeh-green' },
    perk: { ...PLAIN_PERK, name: 'Steady hand', desc: 'Recoil 15% lower.', recoilMul: 0.85 },
    desc: 'Beirut born, in a cedar-green jacket and a white-green keffiyeh, steady on the trigger.',
    unlock: { kind: 'free' },
    botNames: ['Rami Al-Janoubi', 'Faris Al-Trabulsi', 'Hadi Al-Baalbaki', 'Elie Al-Kaslik'],
  },
  {
    id: 'saudi',
    name: 'Fahd Al-Najdi',
    country: 'Saudi Arabia',
    city: 'Riyadh',
    flag: '🇸🇦',
    base: 'scout',
    look: { cloth: '#efeade', clothAlt: '#dcd5c3', pattern: 'plain', headgear: 'ghutra', cloak: 'bisht' },
    perk: { ...PLAIN_PERK, name: 'Falcon eye', desc: 'Aiming spread 15% tighter.', adsSpreadMul: 0.85 },
    desc: 'A Najdi fighter in a white thobe, a white ghutra with a black agal and a black bisht.',
    unlock: { kind: 'coins', cost: 300 },
    botNames: ['Sultan Al-Harbi', 'Turki Al-Qahtani', 'Meshari Al-Dosari', 'Nasser Al-Otaibi'],
  },
  {
    id: 'egyptian',
    name: 'Amr Al-Saidi',
    country: 'Egypt',
    city: 'Cairo',
    flag: '🇪🇬',
    base: 'ranger',
    look: { cloth: '#cbb88f', clothAlt: '#a68f68', pattern: 'stripes', headgear: 'tarboosh' },
    perk: { ...PLAIN_PERK, name: 'Iron body', desc: '15 more health.', healthMul: 1.15 },
    desc: 'An Upper Egyptian in a beige galabeya and a red tarboosh, built to take a hit.',
    unlock: { kind: 'achievement', stat: 'kills', need: 10 },
    botNames: ['Tarek Al-Masri', 'Hossam Al-Iskandari', 'Karim Al-Saeedi', 'Sherif Al-Delta'],
  },
  {
    id: 'moroccan',
    name: 'Youssef Al-Marrakshi',
    country: 'Morocco',
    city: 'Marrakesh',
    flag: '🇲🇦',
    base: 'breacher',
    look: { cloth: '#2f5f9e', clothAlt: '#24497c', pattern: 'stripes', headgear: 'hood' },
    perk: { ...PLAIN_PERK, name: 'Quick hands', desc: 'Reloads 15% faster.', reloadMul: 0.85 },
    desc: 'From Marrakesh: a blue djellaba with the hood up, quick to reload.',
    unlock: { kind: 'coins', cost: 500 },
    botNames: ['Hamza Al-Fassi', 'Ayoub Al-Dari', 'Mehdi Al-Rbati', 'Anas Al-Tanjawi'],
  },
]

export const DEFAULT_ROSTER_ID: RosterId = 'syrian'

const BY_ID = new Map<string, RosterDef>(ROSTER.map((def) => [def.id, def] as const))

export const isRosterId = (value: unknown): value is RosterId => typeof value === 'string' && BY_ID.has(value)

export const normalizeRosterId = (value: unknown): RosterId => (isRosterId(value) ? value : DEFAULT_ROSTER_ID)

export function getRosterDef(id: string): RosterDef {
  return BY_ID.get(id) ?? BY_ID.get(DEFAULT_ROSTER_ID)!
}

/** The hex colour string of an outfit, turned into a number for three.js. */
export const hexColor = (hex: string): number => parseInt(hex.replace('#', ''), 16)

// ── Teams ────────────────────────────────────────────────────────────────────
// Every map pairs the player's side (blue) with the enemy side (red) from the
// roster's countries, so the bots carry names and clothes from their own team.

export interface MatchTeams {
  blue: RosterId
  red: RosterId
}

const MAP_TEAMS: Record<string, MatchTeams> = {
  beirut: { blue: 'lebanese', red: 'syrian' },
  damascus: { blue: 'syrian', red: 'lebanese' },
  amman: { blue: 'syrian', red: 'saudi' },
  cairo: { blue: 'egyptian', red: 'saudi' },
  riyadh: { blue: 'saudi', red: 'egyptian' },
  casablanca: { blue: 'moroccan', red: 'egyptian' },
  dust2: { blue: 'saudi', red: 'egyptian' },
  mirage: { blue: 'moroccan', red: 'syrian' },
  deathmatch1: { blue: 'saudi', red: 'syrian' },
}

const DEFAULT_TEAMS: MatchTeams = { blue: 'syrian', red: 'lebanese' }

let teams: MatchTeams = { ...DEFAULT_TEAMS }

export function setTeamsForMap(mapId: string): MatchTeams {
  const picked = MAP_TEAMS[mapId] ?? DEFAULT_TEAMS
  teams = { blue: picked.blue, red: picked.red }
  return teams
}

export function getMatchTeams(): MatchTeams {
  return teams
}

/** Which roster a team (the game's 'blue' or 'red') fights for. */
export function teamRoster(team: string): RosterId {
  return team === 'blue' ? teams.blue : team === 'red' ? teams.red : DEFAULT_TEAMS.red
}

/** The team's name as an English dictionary key: 'Team Syria'. */
export function teamLabel(team: string): string {
  return `Team ${getRosterDef(teamRoster(team)).country}`
}

/** The team's country name: 'Syria'. */
export function teamCountry(team: string): string {
  return getRosterDef(teamRoster(team)).country
}

/** What the game says for a roster's unlock line. */
export function unlockText(def: RosterDef): string {
  if (def.unlock.kind === 'free') return 'Unlocked'
  if (def.unlock.kind === 'coins') return `Unlock ${def.unlock.cost} coins`
  return `Achievement: ${def.unlock.need} kills`
}
