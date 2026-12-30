/**
 * STRIKE 3D — the loadout's Arab roster: five cards, one per country. A card
 * that is open picks the character; a card locked by coins opens right there
 * when enough coins were earned; a card locked by an achievement says what to
 * do. The coins balance sits in the title line.
 */
import { getRosterDef, ROSTER, type RosterDef, type RosterId } from '../character/roster'
import {
  isUnlocked, loadProfile, loadStoredRoster, selectRoster, unlockWithCoins,
} from '../profile/progression'
import { el } from './dom'

export interface RosterPickerOptions {
  /** A character was picked (already saved). */
  onSelect: (id: RosterId) => void
}

export interface RosterPicker {
  element: HTMLElement
  refresh: () => void
}

function stateText(def: RosterDef, coins: number, selected: RosterId): string {
  const profile = loadProfile()
  if (isUnlocked(def.id, profile)) return def.id === selected ? 'Selected' : 'Unlocked'
  if (def.unlock.kind === 'coins') {
    return coins >= def.unlock.cost ? `Unlock ${def.unlock.cost} coins` : `Need ${def.unlock.cost} coins`
  }
  if (def.unlock.kind === 'achievement') return `Achievement: ${def.unlock.need} kills`
  return 'Unlocked'
}

export function createRosterPicker(options: RosterPickerOptions): RosterPicker {
  const coins = el('b', 'roster-coins-value', '0')
  const header = el('h3', 'step-title roster-title', 'Arab squad', el('span', 'roster-coins', coins, ' coins'))
  const grid = el('div', 'roster-cards')
  const detailName = el('strong', 'roster-detail-name', '')
  const detailFrom = el('span', 'roster-detail-from', '')
  const detailDesc = el('p', 'roster-detail-desc', '')
  const detailPerkName = el('b', 'roster-detail-perk-name', '')
  const detailPerkDesc = el('span', 'roster-detail-perk-desc', '')
  const detail = el(
    'div', 'roster-detail',
    el('div', 'roster-detail-head', detailName, detailFrom),
    detailDesc,
    el('p', 'roster-detail-perk', el('em', '', 'Perk'), detailPerkName, detailPerkDesc),
  )

  const cards = new Map<RosterId, { card: HTMLButtonElement; state: HTMLElement }>()

  const refresh = () => {
    const profile = loadProfile()
    const selected = loadStoredRoster()
    coins.textContent = String(profile.coins)
    for (const def of ROSTER) {
      const entry = cards.get(def.id)
      if (!entry) continue
      const unlocked = isUnlocked(def.id, profile)
      entry.card.classList.toggle('is-selected', def.id === selected)
      entry.card.classList.toggle('is-locked', !unlocked)
      entry.card.classList.toggle('is-achievement', def.unlock.kind === 'achievement')
      entry.card.setAttribute('aria-pressed', String(def.id === selected))
      entry.state.textContent = stateText(def, profile.coins, selected)
    }
    const shown = getRosterDef(selected)
    detailName.textContent = shown.name
    detailFrom.replaceChildren(
      el('span', 'roster-flag', shown.flag),
      el('span', '', shown.country),
      el('span', '', ' · '),
      el('span', '', shown.city),
    )
    detailDesc.textContent = shown.desc
    detailPerkName.textContent = `${shown.perk.name}: `
    detailPerkDesc.textContent = shown.perk.desc
  }

  for (const def of ROSTER) {
    const state = el('span', 'roster-state', '')
    const card = el(
      'button', 'roster-card',
      el('span', 'roster-flag', def.flag),
      el('strong', 'roster-name', def.name),
      el('span', 'roster-country', def.country),
      el('span', 'roster-city', def.city),
      el('em', 'roster-perk', def.perk.name),
      state,
    ) as HTMLButtonElement
    card.type = 'button'
    card.dataset.nav = ''
    card.dataset.roster = def.id
    card.addEventListener('click', () => {
      if (isUnlocked(def.id)) {
        if (selectRoster(def.id)) {
          options.onSelect(def.id)
          refresh()
        }
        return
      }
      if (def.unlock.kind === 'coins' && unlockWithCoins(def.id)) {
        selectRoster(def.id)
        options.onSelect(def.id)
      }
      refresh()
    })
    cards.set(def.id, { card, state })
    grid.append(card)
  }

  refresh()
  const element = el('section', 'roster-picker', header, grid, detail)
  return { element, refresh }
}
