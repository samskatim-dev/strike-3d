import { Vector3 } from 'three'
import type { Enemy } from '../ai/Enemy'
import type { DamageSystem } from '../ai/DamageSystem'
import type { NavGrid } from '../ai/NavGrid'
import { EnemySquad } from '../ai/EnemySquad'
import { spawnRegisteredEnemy, isSpawnSafe } from '../setup/enemyLifecycle'
import { distXZ } from '../ai/enemyConstants'
import { announcer } from '../audio/announcer'
import type { Match } from './session'
import type { MatchPhase, TdmDeps, TdmState } from './TdmMatch'

export interface DefendConfig {
  /** Attackers in each wave. */
  bots: number
  /** How many waves the player has to hold off. */
  waves: number
}

const COUNTDOWN_TIME = 3
const WAVE_END_TIME = 3.5
/** How close to the point an attacker has to stand to take it. */
const CAPTURE_RADIUS = 5.5
/** Seconds one attacker alone needs to take the point. */
const CAPTURE_TIME = 22
/** Seconds between dying and coming back, while the wave goes on. */
const RESPAWN_DELAY = 4
const MIN_SPAWN_DIST = 14
const MAX_SPAWN_DIST = 46
const MIN_SPAWN_GAP = 3

/**
 * Defend: the player holds one point (the map's spawn point) against waves of
 * bots. Attackers walk for the point; standing inside its ring takes it over.
 * Clear every wave before the point falls to win.
 *
 * Its state has the shape of a team-deathmatch state so the HUD's score panel
 * (round = wave, your wins = waves held, the marks = attackers alive) works
 * without changes; the banner comes from `notice`.
 */
export class DefendMatch implements Match {
  private readonly damage: DamageSystem
  readonly squad: EnemySquad
  private cfg: DefendConfig

  phase: MatchPhase = 'countdown'
  wave = 1
  wavesCleared = 0
  private timer = COUNTDOWN_TIME
  private banner = ''
  private capture = 0
  private siteLost = false
  private respawnTimer = RESPAWN_DELAY
  private readonly objective = new Vector3()
  private readonly targets = new Map<Enemy, Vector3>()

  /** Fired when a wave or the match moves on, e.g. for sounds. */
  onPhaseChange?: (phase: MatchPhase, playerWon: boolean) => void
  /** Fired when the match is fully decided; caller returns to the menu. */
  onMatchOver?: (playerWon: boolean) => void

  constructor(private deps: TdmDeps, cfg: DefendConfig) {
    this.cfg = { bots: Math.max(1, cfg.bots), waves: Math.max(1, cfg.waves) }
    this.damage = deps.damage
    this.squad = new EnemySquad(
      { player: deps.player, damage: deps.damage, events: deps.enemyEvents, getViewpoint: deps.getViewpoint },
      { guide: { destination: (enemy) => this.targets.get(enemy) ?? this.objective } },
    )
    deps.player.team = 'blue'
    this.objective.copy(deps.getPlayerSpawn())
    this.objective.y = 0.9
    this.startWave()
  }

  get state(): TdmState {
    const lost = /lost|fell/i.test(this.banner)
    const banner = { title: this.banner, detail: `Waves held ${this.wavesCleared} of ${this.cfg.waves}`, tone: lost ? 'bad' as const : 'good' as const }
    const captureNotice = this.capture >= 0.08
      ? { title: 'Hold the point', detail: `Capture ${Math.round(this.capture * 100)}%`, tone: this.capture > 0.6 ? 'bad' as const : 'neutral' as const }
      : null
    return {
      mode: 'tdm',
      phase: this.phase,
      round: this.wave,
      playerRoundWins: this.wavesCleared,
      botRoundWins: 0,
      roundsToWin: this.cfg.waves,
      botsAlive: this.damage.aliveOnTeam('red'),
      botsTotal: this.squad.members.length,
      banner: this.banner,
      timer: Math.max(0, this.timer),
      notice: this.phase === 'active'
        ? captureNotice
        : this.phase === 'countdown'
          ? { title: `Wave ${this.wave}`, detail: `Starts in ${Math.max(1, Math.ceil(this.timer))}. Hold the point`, tone: 'neutral' as const }
          : banner,
    }
  }

  /** The point being held. */
  get point(): Readonly<Vector3> {
    return this.objective
  }

  /** Spawn a fresh wave of attackers around the point and begin the countdown. */
  private startWave() {
    this.squad.clear()
    this.targets.clear()
    const nav = this.deps.getNav()
    const player = this.deps.player
    player.respawn(this.deps.getPlayerSpawn())
    this.respawnTimer = RESPAWN_DELAY

    const spawns: Vector3[] = []
    for (let i = 0; i < this.cfg.bots; i++) {
      const spawn = this.pickSpawn(nav, spawns)
      if (!spawn) continue
      spawns.push(spawn)
      const e = spawnRegisteredEnemy({ physics: this.deps.physics, scene: this.deps.scene, pool: this.deps.pool, damage: this.damage }, spawn)
      e.hunting = false
      this.squad.add(e)
      this.targets.set(e, this.ringPoint(spawn, i))
    }

    this.phase = 'countdown'
    this.timer = COUNTDOWN_TIME
    this.capture = 0
    this.siteLost = false
    this.banner = `Wave ${this.wave}`
  }

  /** Where this attacker will stand once it reaches the point: on its side of the ring. */
  private ringPoint(spawn: Vector3, index: number): Vector3 {
    const dx = spawn.x - this.objective.x
    const dz = spawn.z - this.objective.z
    const length = Math.hypot(dx, dz)
    const angle = length > 0.5 ? Math.atan2(dz, dx) : (index / Math.max(1, this.cfg.bots)) * Math.PI * 2
    const radius = 1.8 + (index % 3) * 0.7
    return new Vector3(this.objective.x + Math.cos(angle) * radius, this.objective.y, this.objective.z + Math.sin(angle) * radius)
  }

  private pickSpawn(nav: NavGrid, taken: Vector3[]): Vector3 | null {
    for (let tries = 0; tries < 600; tries++) {
      const p = nav.randomWalkable()
      if (!p) continue
      const distance = distXZ(p, this.objective)
      if (distance < MIN_SPAWN_DIST || distance > MAX_SPAWN_DIST) continue
      if (taken.some((s) => distXZ(s, p) < MIN_SPAWN_GAP)) continue
      if (isSpawnSafe(this.deps.physics, p)) return p
    }
    const r = MIN_SPAWN_DIST + MIN_SPAWN_GAP * taken.length
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2
      const p = nav.nearestWalkable(new Vector3(this.objective.x + Math.cos(angle) * r, this.objective.y + 1, this.objective.z + Math.sin(angle) * r), 12)
      if (p && isSpawnSafe(this.deps.physics, p)) return p
    }
    return nav.randomWalkable()
  }

  update(dt: number) {
    const nav = this.deps.getNav()
    this.squad.update(dt, nav, this.phase === 'active')

    // The player comes back while the wave goes on.
    if (!this.deps.player.alive) {
      this.respawnTimer -= dt
      if (this.respawnTimer <= 0 && (this.phase === 'active' || this.phase === 'countdown')) {
        this.respawnTimer = RESPAWN_DELAY
        this.deps.player.respawn(this.deps.getPlayerSpawn())
      }
    }

    if (this.phase === 'active') {
      this.checkWave(dt)
      return
    }

    this.timer -= dt
    if (this.timer > 0) return
    if (this.phase === 'countdown') {
      this.banner = ''
      this.setPhase('active')
    } else if (this.phase === 'roundEnd') {
      if (this.siteLost) {
        this.onMatchOver?.(false)
      } else if (this.wavesCleared >= this.cfg.waves) {
        this.banner = 'You held the site'
        this.timer = WAVE_END_TIME
        this.setPhase('matchEnd')
      } else {
        this.wave++
        this.startWave()
      }
    } else {
      this.onMatchOver?.(!this.siteLost)
    }
  }

  private checkWave(dt: number) {
    const alive = this.squad.members.filter((e) => e.alive)
    let inside = 0
    for (const enemy of alive) {
      if (distXZ(enemy.position, this.objective) <= CAPTURE_RADIUS) inside++
    }
    // Attackers standing on the point take it; with none there it slowly clears.
    this.capture += inside > 0 ? (dt * inside) / CAPTURE_TIME : -dt * 0.08
    this.capture = Math.max(0, Math.min(1, this.capture))

    if (this.capture >= 1) {
      this.siteLost = true
      this.banner = 'The site was lost'
      this.timer = WAVE_END_TIME
      this.setPhase('roundEnd')
      return
    }
    if (alive.length === 0) {
      this.wavesCleared++
      this.banner = 'Wave cleared'
      this.timer = WAVE_END_TIME
      this.setPhase('roundEnd')
    }
  }

  private setPhase(phase: MatchPhase) {
    this.phase = phase
    if (phase === 'active') announcer.wave(this.wave)
    else if (phase === 'roundEnd') {
      if (this.siteLost) announcer.siteLost()
      else announcer.waveCleared()
    } else if (phase === 'matchEnd') announcer.siteHeld()
    this.onPhaseChange?.(phase, !this.siteLost && (phase === 'active' || this.wavesCleared > 0))
  }

  dispose() {
    this.squad.clear()
  }
}
