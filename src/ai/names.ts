import { getRosterDef, teamRoster, type RosterId } from '../character/roster'

/** Who a bot is: a unique id, a name in the dictionary and the country roster it fights for. */
export interface BotIdentity {
  id: string
  name: string
  roster?: RosterId
}

let seq = 0

/**
 * A name, a country and a unique id for one bot. Each team's bots take their
 * names from that team's country (see `setTeamsForMap`), and wear its clothes.
 */
export function nextBotIdentity(team: string = 'red'): BotIdentity {
  const roster = teamRoster(team)
  const names = getRosterDef(roster).botNames
  const index = seq++
  return { id: `local_bot_${index}`, name: names[index % names.length], roster }
}
