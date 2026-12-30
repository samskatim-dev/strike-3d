// STRIKE 3D — Counter-Strike economy and round rules, kept free of three.js so
// they can be unit-tested on their own (node --test). Sources: docs/CS-STUDY.md.
//
//   - start of each half: $800, at most $16,000 in hand
//   - round won by elimination / time: $3,250, by bomb / defuse: $3,500
//   - loss bonus: $1,400 + $500 per loss in a row, capped at $3,400; each half
//     starts with one loss already counted (so losing the pistol round pays $1,900)
//   - plant / defuse: $300 to the player; T side keeps +$600 when planted and defused
//   - match: 30 rounds (MR15), sides swap after 15, first to 16 wins

export const CS_ECON = {
  startMoney: 800,
  maxMoney: 16000,
  winElimination: 3250,
  winTime: 3250,
  winBomb: 3500,
  winDefuse: 3500,
  lossBase: 1400,
  lossStep: 500,
  maxLosses: 4,
  plantReward: 300,
  defuseReward: 300,
  plantedButDefused: 600,
  /** Each half starts with this many losses on the counter (mp_starting_losses 1). */
  startLosses: 1,
} as const

export const CS_TIMING = {
  /** Buy / freeze time before the round goes live (s). CS2 default mp_freezetime 15. */
  freeze: 15,
  /** How long the shop stays open once the round is live (s). */
  buyWindow: 20,
  /** Round clock before a plant (s). */
  round: 115,
  /** C4 fuse after the plant (s). */
  bomb: 40,
  /** Planting time (s). */
  plant: 3.2,
  /** Defusing without a kit, and with one (s). */
  defuse: 10,
  defuseKit: 5,
  /** Pause between rounds (s). CS2 default mp_round_restart_delay 7. */
  roundEnd: 7,
  /** Rounds in each half; first to roundsToWin takes the match. */
  halfRounds: 15,
  roundsToWin: 16,
} as const

/** The loss bonus paid for a lost round, with `losses` on the counter (1..4). */
export function lossBonus(losses: number): number {
  const step = Math.max(0, Math.min(CS_ECON.maxLosses, Math.floor(losses)))
  return CS_ECON.lossBase + CS_ECON.lossStep * step
}

/** The counter after a round: a win steps it down one, a loss steps it up one. */
export function nextLosses(losses: number, won: boolean): number {
  return won ? Math.max(0, losses - 1) : Math.min(CS_ECON.maxLosses, losses + 1)
}

export type RoundWinKind = 'elim' | 'time' | 'bomb' | 'defuse'

/** What every player of the winning side gets. */
export function roundWinReward(kind: RoundWinKind): number {
  if (kind === 'bomb') return CS_ECON.winBomb
  if (kind === 'defuse') return CS_ECON.winDefuse
  if (kind === 'time') return CS_ECON.winTime
  return CS_ECON.winElimination
}

export function clampMoney(money: number): number {
  return Math.max(0, Math.min(CS_ECON.maxMoney, Math.round(money)))
}

/** The side the player's team plays in this round (1-based). */
export function sideOfRound(round: number, startSide: 'T' | 'CT', halfRounds: number = CS_TIMING.halfRounds): 'T' | 'CT' {
  const secondHalf = Math.floor((Math.max(1, round) - 1) / halfRounds) % 2 === 1
  if (!secondHalf) return startSide
  return startSide === 'T' ? 'CT' : 'T'
}

/** Whether the match is decided, given both scores and the rounds played. */
export function matchWinner(blue: number, red: number, round: number, roundsToWin: number = CS_TIMING.roundsToWin, halfRounds: number = CS_TIMING.halfRounds): 'blue' | 'red' | 'draw' | null {
  if (blue >= roundsToWin) return 'blue'
  if (red >= roundsToWin) return 'red'
  if (round > halfRounds * 2) return blue === red ? 'draw' : blue > red ? 'blue' : 'red'
  return null
}
