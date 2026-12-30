// STRIKE 3D — Counter-Strike style bomb defusal: rounds, economy, a shop,
// bombsite A / B, planting and defusing. 5 v 5 (player + 4 allies against 5
// bots; the counts are configurable for tests). The rules follow CS2
// Competitive (see docs/CS-STUDY.md and csRules.ts):
//
//   - 30 rounds (MR15): 15 per half, sides swap at half time, first to 16 wins
//   - a round is won by eliminating the other side, by the bomb exploding,
//     by defusing it, or (for the CT side) by running out the clock
//   - $800 at the start of each half; win $3,250 / $3,500 (bomb); loss bonus
//     $1,400 + $500 a loss (cap $3,400), the half starts one loss in
//   - the shop is open during the 15 s freeze time and the first 20 s of the round
//   - T spawns south, CT north; the bomb is planted inside site A or B and
//     burns for 40 s; defusing takes 10 s, or 5 s with a kit ($400, CT only)
import { BoxGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PointLight, RingGeometry, Sprite, SpriteMaterial, Vector3 } from 'three'
import type { Enemy } from '../ai/Enemy'
import type { DamageSystem } from '../ai/DamageSystem'
import { distXZ } from '../ai/enemyConstants'
import { EnemySquad } from '../ai/EnemySquad'
import type { MapLayout } from '../maps/layoutTypes'
import { spawnRegisteredEnemy, isSpawnSafe } from '../setup/enemyLifecycle'
import { dlog } from '../debug/log'
import type { WeaponId } from '../weapon/WeaponData'
import type { ThrowableId } from '../weapon/throwables'
import type { WeaponLogicSystem } from '../weapon/WeaponLogicSystem'
import { csItem, csItemsFor, defaultPistol, killRewardFor, type CsItem } from '../weapon/csWeapons'
import type { Match } from './session'
import type { MatchPhase, TdmDeps, TdmState } from './TdmMatch'
import { CS_ECON, CS_TIMING, clampMoney, lossBonus, matchWinner, nextLosses, roundWinReward, sideOfRound, type RoundWinKind } from './csRules'

export interface CsConfig {
  /** Bots on the other side (default 5). */
  bots?: number
  /** Teammates on the player's side besides the player (default 4). */
  allies?: number
  /** Rounds the player's team needs to take the match (default 16 of 30). */
  roundsToWin?: number
  /** Freeze / buy time in seconds (default 10). Shorter is handy for tests. */
  freeze?: number
}

export interface CsDeps extends TdmDeps {
  logic: WeaponLogicSystem
  layout: MapLayout | null
  /** True while the use key (E) is held. */
  isUseHeld: () => boolean
  /** A flashbang went off: the screen goes white for `power` 0..1. */
  onFlash?: (power: number) => void
  /** The bomb exploded at `at`. */
  onExplode?: (at: Vector3) => void
}

export type CsSide = 'T' | 'CT'

export interface CsState extends TdmState {
  cs: {
    side: CsSide
    money: number
    round: number
    roundsToWin: number
    halfRounds: number
    /** buy = freeze time, live = round clock running, roundEnd, matchEnd. */
    phase: 'buy' | 'live' | 'roundEnd' | 'matchEnd'
    timer: number
    scoreT: number
    scoreCT: number
    bomb: { planted: boolean; site: 'A' | 'B' | null; timer: number; defuse: number; defusing: boolean }
    plant: { progress: number; canPlant: boolean; site: 'A' | 'B' | null }
    defuse: { progress: number; canDefuse: boolean }
    prompt: string | null
    kit: boolean
    canBuy: boolean
    loadout: { primary: string | null; secondary: string }
    aliveYours: number
    aliveTheirs: number
    lastRound: { winner: 'blue' | 'red'; kind: RoundWinKind; text: string } | null
  }
}

interface GrenadeBag {
  grenade: number
  smoke: number
  flash: number
  molotov: number
}

interface Loadout {
  primary: WeaponId | null
  secondary: WeaponId
  grenades: GrenadeBag
  kit: boolean
}

interface Fire {
  at: Vector3
  left: number
  tick: number
  mesh: Mesh
}

const SITE_RADIUS_PAD = 0
const DEFUSE_RADIUS = 1.6
const BOT_DEFUSE_RADIUS = 1.5
const BOT_PLANT_TIME = CS_TIMING.plant

/** A small billboard letter for a bomb site. */
function siteLetter(letter: string, color: string): Sprite {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = 'rgba(0,0,0,0)'
    ctx.fillRect(0, 0, 128, 128)
    ctx.font = 'bold 96px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = color
    ctx.fillText(letter, 64, 70)
  }
  const texture = new CanvasTexture(canvas)
  const sprite = new Sprite(new SpriteMaterial({ map: texture, transparent: true, depthWrite: false }))
  sprite.scale.set(2.4, 2.4, 1)
  return sprite
}

export class CsMatch implements Match {
  private readonly damage: DamageSystem
  readonly squad: EnemySquad
  private readonly allies: EnemySquad
  private readonly cfg: { bots: number; allies: number; roundsToWin: number; freeze: number }
  private readonly startSide: CsSide = 'T'

  phase: MatchPhase = 'countdown'
  round = 1
  private timer: number = CS_TIMING.freeze
  private banner = ''
  private roundClock = 0
  private blueScore = 0
  private redScore = 0
  private losses: number = CS_ECON.startLosses
  private money: number = CS_ECON.startMoney

  private bombPlanted = false
  private bombSite: 'A' | 'B' | null = null
  private bombPos = new Vector3()
  private bombTimer = 0
  private bombMesh: Group | null = null
  private playerPlantProgress = 0
  private playerDefuseProgress = 0
  private botPlantTimer = 0
  private botPlantBy: Enemy | null = null
  private botDefuser: Enemy | null = null
  private botDefuseProgress = 0
  private playerDefused = false

  private loadout: Loadout = { primary: null, secondary: 'glock', grenades: { grenade: 0, smoke: 0, flash: 0, molotov: 0 }, kit: false }
  private survivedLastRound = false
  private lastRound: { winner: 'blue' | 'red'; kind: RoundWinKind; text: string } | null = null

  private readonly goals = new Map<Enemy, Vector3>()
  private readonly botSites = new Map<Enemy, 'A' | 'B'>()
  private readonly markers = new Group()
  private readonly fires: Fire[] = []

  /** Fired when a round or the match moves on, e.g. for sounds. */
  onPhaseChange?: (phase: MatchPhase, playerWon: boolean) => void
  /** Fired when the match is fully decided; caller returns to the menu. */
  onMatchOver?: (playerWon: boolean) => void

  constructor(private deps: CsDeps, cfg: CsConfig = {}) {
    this.cfg = {
      bots: Math.max(1, cfg.bots ?? 5),
      allies: Math.max(0, cfg.allies ?? 4),
      roundsToWin: cfg.roundsToWin ?? CS_TIMING.roundsToWin,
      freeze: Math.max(0.2, cfg.freeze ?? CS_TIMING.freeze),
    }
    this.damage = deps.damage
    deps.player.team = 'blue'
    this.squad = new EnemySquad(
      { player: deps.player, damage: deps.damage, events: deps.enemyEvents, getViewpoint: deps.getViewpoint },
      { guide: { destination: (enemy) => this.goalOf(enemy) }, foes: () => [deps.player, ...this.allies.members] },
    )
    this.allies = new EnemySquad(
      { player: deps.player, damage: deps.damage, events: deps.enemyEvents, getViewpoint: deps.getViewpoint },
      { guide: { destination: (enemy) => this.goalOf(enemy) }, foes: () => this.squad.members },
    )
    this.buildSiteMarkers()
    this.startRound()
  }

  // ── Layout ────────────────────────────────────────────────────────────────

  private get csLayout() {
    return this.deps.layout?.cs ?? null
  }

  private siteCenter(site: 'A' | 'B'): Vector3 {
    const cs = this.csLayout
    if (!cs) return new Vector3(site === 'A' ? 18 : -18, 0, -10)
    const s = cs.sites[site]
    return new Vector3(s.x, 0, s.z)
  }

  private siteAt(point: Vector3): 'A' | 'B' | null {
    const cs = this.csLayout
    if (!cs) return null
    for (const key of ['A', 'B'] as const) {
      const s = cs.sites[key]
      const d = Math.hypot(point.x - s.x, point.z - s.z)
      if (d <= s.r - SITE_RADIUS_PAD) return key
    }
    return null
  }

  private sideSpawns(side: CsSide): Array<[number, number]> {
    const cs = this.csLayout
    const fallback: Array<[number, number]> = side === 'T' ? [[0, 24], [-4, 24], [4, 24], [-8, 24], [8, 24]] : [[0, -26], [-4, -26], [4, -26], [-8, -26], [8, -26]]
    if (!cs) return fallback
    return side === 'T' ? cs.tSpawns : cs.ctSpawns
  }

  private buildSiteMarkers() {
    const cs = this.csLayout
    if (!cs) return
    for (const key of ['A', 'B'] as const) {
      const s = cs.sites[key]
      const color = key === 'A' ? 0xff9a3c : 0x4aa3ff
      const ring = new Mesh(
        new RingGeometry(Math.max(0.2, s.r - 0.18), s.r, 48),
        new MeshBasicMaterial({ color, transparent: true, opacity: 0.55, side: DoubleSide, depthWrite: false }),
      )
      ring.rotation.x = -Math.PI / 2
      ring.position.set(s.x, 0.04, s.z)
      ring.name = `cs-site-${key}`
      const letter = siteLetter(key, key === 'A' ? '#ffb15c' : '#7cc0ff')
      letter.position.set(s.x, 3.2, s.z)
      letter.name = `cs-site-letter-${key}`
      this.markers.add(ring, letter)
    }
    this.deps.scene.add(this.markers)
  }

  // ── State ─────────────────────────────────────────────────────────────────

  private get side(): CsSide {
    return sideOfRound(this.round, this.startSide, CS_TIMING.halfRounds)
  }

  private get csPhase(): CsState['cs']['phase'] {
    if (this.phase === 'countdown') return 'buy'
    if (this.phase === 'active') return 'live'
    if (this.phase === 'roundEnd') return 'roundEnd'
    return 'matchEnd'
  }

  /** Whether the shop is open right now. */
  private get buyOpen(): boolean {
    if (!this.deps.player.alive) return false
    if (this.phase === 'countdown') return true
    return this.phase === 'active' && this.roundClock <= CS_TIMING.buyWindow
  }

  private get aliveBlue(): number {
    return (this.deps.player.alive ? 1 : 0) + this.allies.members.filter((e) => e.alive).length
  }

  private get aliveRed(): number {
    return this.squad.members.filter((e) => e.alive).length
  }

  private prompt(): string | null {
    if (this.phase !== 'active' || !this.deps.player.alive) return null
    if (this.side === 'T') {
      if (!this.bombPlanted) {
        const site = this.siteAt(this.deps.player.position)
        if (site) return this.deps.isUseHeld() ? `Planting at ${site}…` : `Hold E to plant at ${site}`
      }
      return null
    }
    if (this.bombPlanted) {
      const near = distXZ(this.deps.player.position, this.bombPos) <= DEFUSE_RADIUS
      if (near) return this.deps.isUseHeld() ? 'Defusing…' : `Hold E to defuse (${this.loadout.kit ? '5' : '10'} s)`
    }
    return null
  }

  get state(): CsState {
    const side = this.side
    return {
      mode: 'tdm',
      phase: this.phase,
      round: this.round,
      playerRoundWins: this.blueScore,
      botRoundWins: this.redScore,
      roundsToWin: this.cfg.roundsToWin,
      botsAlive: this.aliveRed,
      botsTotal: this.squad.members.length,
      banner: this.banner,
      timer: Math.max(0, this.timer),
      notice: this.notice(),
      cs: {
        side,
        money: this.money,
        round: Math.round(this.round),
        roundsToWin: this.cfg.roundsToWin,
        halfRounds: CS_TIMING.halfRounds,
        phase: this.csPhase,
        timer: Math.max(0, this.timer),
        scoreT: side === 'T' ? this.blueScore : this.redScore,
        scoreCT: side === 'CT' ? this.blueScore : this.redScore,
        bomb: {
          planted: this.bombPlanted,
          site: this.bombSite,
          timer: Math.max(0, this.bombTimer),
          defuse: this.botDefuseProgress,
          defusing: this.botDefuser !== null,
        },
        plant: {
          progress: Math.max(0, Math.min(1, this.playerPlantProgress / CS_TIMING.plant)),
          canPlant: this.side === 'T' && !this.bombPlanted && this.deps.player.alive && this.siteAt(this.deps.player.position) !== null,
          site: this.siteAt(this.deps.player.position),
        },
        defuse: {
          progress: Math.max(0, Math.min(1, this.playerDefuseProgress / (this.loadout.kit ? CS_TIMING.defuseKit : CS_TIMING.defuse))),
          canDefuse: this.side === 'CT' && this.bombPlanted && this.deps.player.alive && distXZ(this.deps.player.position, this.bombPos) <= DEFUSE_RADIUS,
        },
        prompt: this.prompt(),
        kit: this.loadout.kit,
        canBuy: this.buyOpen,
        loadout: { primary: this.loadout.primary, secondary: this.loadout.secondary },
        aliveYours: this.aliveBlue,
        aliveTheirs: this.aliveRed,
        lastRound: this.lastRound,
      },
    }
  }

  private notice(): TdmState['notice'] {
    const side = this.side
    if (this.phase === 'countdown') {
      const secs = Math.max(1, Math.ceil(this.timer))
      return { title: `Round ${this.round} — Buy time`, detail: `${side === 'T' ? 'Terrorists (you)' : 'Counter-Terrorists (you)'} · shop open ${secs}s`, tone: 'neutral' }
    }
    if (this.phase === 'active') {
      if (this.bombPlanted) return { title: `Bomb planted at ${this.bombSite}`, detail: `${Math.max(0, Math.ceil(this.bombTimer))} s to defuse or explode`, tone: 'bad' }
      return null
    }
    if (this.phase === 'roundEnd') return { title: this.lastRound?.text ?? this.banner, detail: `You $${this.money}`, tone: this.lastRound?.winner === 'blue' ? 'good' : 'bad' }
    return { title: this.banner, detail: 'Back to the menu', tone: this.blueScore >= this.redScore ? 'good' : 'bad' }
  }

  // ── Rounds ────────────────────────────────────────────────────────────────

  private startRound() {
    this.squad.clear()
    this.allies.clear()
    this.goals.clear()
    this.botSites.clear()
    this.removeBomb()
    for (const fire of this.fires) fire.mesh.removeFromParent()
    this.fires.length = 0

    this.bombPlanted = false
    this.bombSite = null
    this.bombTimer = 0
    this.playerPlantProgress = 0
    this.playerDefuseProgress = 0
    this.botPlantTimer = 0
    this.botPlantBy = null
    this.botDefuser = null
    this.botDefuseProgress = 0
    this.playerDefused = false
    this.bombDefused = false
    this.roundClock = 0
    // Half time: money and gear go back to the start.
    if (this.round === CS_TIMING.halfRounds + 1) {
      this.money = CS_ECON.startMoney
      this.losses = CS_ECON.startLosses
      this.survivedLastRound = false
    }

    const side = this.side
    const ownSpawns = this.sideSpawns(side)
    const foeSide: CsSide = side === 'T' ? 'CT' : 'T'
    const foeSpawns = this.sideSpawns(foeSide)

    // What the player keeps: everything if they lived, otherwise the side's pistol and knife.
    if (!this.survivedLastRound) {
      this.loadout = {
        primary: null,
        secondary: defaultPistol(side),
        grenades: { grenade: 0, smoke: 0, flash: 0, molotov: 0 },
        kit: false,
      }
    }
    if (side === 'CT' && !this.csLayout) this.loadout.secondary = defaultPistol(side)

    const playerSpawn = ownSpawns[0] ?? [0, 24]
    this.deps.player.respawn(new Vector3(playerSpawn[0], 0.5, playerSpawn[1]))
    this.applyLoadout()

    // Where the player's team goes: attackers walk to a site (half A, half B),
    // defenders hold the sites.
    const goals: Array<'A' | 'B'> = []
    for (let i = 0; i < this.cfg.allies; i++) goals.push(i % 2 === 0 ? 'A' : 'B')

    // Allies (blue).
    for (let i = 0; i < this.cfg.allies; i++) {
      const spawn = ownSpawns[(i + 1) % ownSpawns.length] ?? playerSpawn
      const spot = this.freeSpawn(spawn, [this.deps.player.position])
      const bot = spawnRegisteredEnemy({ physics: this.deps.physics, scene: this.deps.scene, pool: this.deps.pool, damage: this.damage }, spot, 10, { team: 'blue' })
      bot.hunting = false
      this.allies.add(bot)
      this.assignGoal(bot, goals[i])
    }

    // Enemies (red).
    for (let i = 0; i < this.cfg.bots; i++) {
      const spawn = foeSpawns[i % foeSpawns.length] ?? [0, -26]
      const spot = this.freeSpawn(spawn, [this.deps.player.position, ...this.allies.members.map((e) => e.position)])
      const bot = spawnRegisteredEnemy({ physics: this.deps.physics, scene: this.deps.scene, pool: this.deps.pool, damage: this.damage }, spot, 10, { team: 'red' })
      bot.hunting = false
      this.squad.add(bot)
      this.assignGoal(bot, i % 2 === 0 ? 'A' : 'B')
    }

    this.phase = 'countdown'
    this.timer = this.cfg.freeze
    this.banner = `Round ${this.round}`
    this.lastRound = null
    dlog(`[CS] round ${this.round} side=${side} money=${this.money} bots=${this.cfg.bots} allies=${this.cfg.allies}`)
  }

  private freeSpawn([x, z]: [number, number], taken: Vector3[]): Vector3 {
    for (let tries = 0; tries < 8; tries++) {
      const angle = (tries / 8) * Math.PI * 2
      const r = tries === 0 ? 0 : 1.4 + (tries % 3) * 0.4
      const p = new Vector3(x + Math.cos(angle) * r, 0.5, z + Math.sin(angle) * r)
      if (taken.some((t) => distXZ(t, p) < 1.0)) continue
      if (isSpawnSafe(this.deps.physics, p)) return p
    }
    return new Vector3(x, 0.5, z)
  }

  /** Send an ally or a bot to a site (attackers bundle around the site, defenders stand on it). */
  private assignGoal(enemy: Enemy, site: 'A' | 'B') {
    this.botSites.set(enemy, site)
    const center = this.siteCenter(site)
    const index = this.botSites.size
    const angle = (index * 2.4) % (Math.PI * 2)
    const r = 1.6 + (index % 3) * 0.9
    this.goals.set(enemy, new Vector3(center.x + Math.cos(angle) * r, 0.5, center.z + Math.sin(angle) * r))
  }

  private goalOf(enemy: Enemy): Vector3 | null {
    if (this.bombPlanted && enemy.team === (this.side === 'T' ? 'red' : 'blue')) {
      // The CT side runs for the bomb once it is down.
      return this.bombPos
    }
    return this.goals.get(enemy) ?? null
  }

  private applyLoadout() {
    this.deps.logic.csLoadout(this.loadout.primary, this.loadout.secondary, { ...this.loadout.grenades })
  }

  /** One of the side's buyable items, priced for the HUD. */
  market(): CsItem[] {
    return csItemsFor(this.side)
  }

  /** Buy something in the shop. */
  buy(id: string): boolean {
    if (!this.buyOpen || !this.deps.player.alive) return false
    const item = csItem(id)
    if (!item) return false
    if (item.side !== 'both' && item.side !== this.side) return false
    if (this.money < item.price) return false
    const bag = this.loadout.grenades
    if (item.slot === 'primary' && item.weapon) {
      if (this.loadout.primary === item.weapon) return false
      this.loadout.primary = item.weapon
    } else if (item.slot === 'secondary' && item.weapon) {
      if (this.loadout.secondary === item.weapon) return false
      this.loadout.secondary = item.weapon
    } else if (item.slot === 'grenade' && item.throwable) {
      const total = bag.grenade + bag.flash + bag.smoke + bag.molotov
      if (total >= 4) return false
      if (item.throwable === 'flash' && bag.flash >= 2) return false
      if (item.throwable !== 'flash' && bag[item.throwable] >= 1) return false
      bag[item.throwable]++
    } else if (item.slot === 'kit') {
      if (this.loadout.kit) return false
      this.loadout.kit = true
    } else {
      return false
    }
    this.money -= item.price
    this.applyLoadout()
    return true
  }

  // ── Bomb ──────────────────────────────────────────────────────────────────

  private plant(site: 'A' | 'B', at: Vector3, by: 'player' | 'bots') {
    this.bombPlanted = true
    this.bombSite = site
    this.bombTimer = CS_TIMING.bomb
    this.bombPos.copy(at).setY(0.2)
    this.playerPlantProgress = 0
    this.botPlantTimer = 0
    this.botDefuseProgress = 0
    this.botDefuser = null
    this.playerDefuseProgress = 0
    this.showBomb()
    if (by === 'player') this.money = clampMoney(this.money + CS_ECON.plantReward)
    // The CT side turns round and runs for it.
    const ctTeam = this.side === 'T' ? 'red' : 'blue'
    for (const member of [...this.squad.members, ...this.allies.members]) {
      if (member.team === ctTeam) this.goals.set(member, this.bombPos.clone())
      else this.goals.delete(member) // attackers hold the site
    }
    dlog(`[CS] bomb planted at ${site} by ${by}`)
  }

  private showBomb() {
    if (this.bombMesh) return
    const group = new Group()
    const body = new Mesh(new BoxGeometry(0.34, 0.2, 0.24), new MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.7 }))
    body.position.y = 0.1
    const keypad = new Mesh(new BoxGeometry(0.12, 0.03, 0.1), new MeshStandardMaterial({ color: 0x8b1a1a, roughness: 0.5, emissive: 0x550000 }))
    keypad.position.set(0.05, 0.21, 0)
    const light = new PointLight(0xff2a1a, 2.2, 4, 2)
    light.position.set(0, 0.35, 0)
    group.add(body, keypad, light)
    group.position.copy(this.bombPos)
    group.name = 'cs-bomb'
    this.bombMesh = group
    this.deps.scene.add(group)
  }

  private removeBomb() {
    if (!this.bombMesh) return
    this.bombMesh.removeFromParent()
    this.bombMesh = null
  }

  // ── Grenade effects ───────────────────────────────────────────────────────

  /** A thrown grenade's time is up: flashbang or molotov. Returns false if this mode doesn't handle it. */
  onGrenadeEnd(id: ThrowableId, at: Vector3, by: { team?: string }): boolean {
    if (id === 'flash') {
      const player = this.deps.player
      const d = distXZ(player.position, at)
      if (player.alive && d < 18) this.deps.onFlash?.(Math.max(0.15, 1 - d / 18))
      for (const enemy of this.squad.members) if (enemy.alive && distXZ(enemy.position, at) < 10) enemy.investigate(at)
      void by
      return true
    }
    if (id === 'molotov') {
      this.ignite(at)
      return true
    }
    return false
  }

  private ignite(at: Vector3) {
    const mesh = new Mesh(
      new CylinderGeometry(3.2, 3.2, 0.5, 20),
      new MeshBasicMaterial({ color: 0xff6a1f, transparent: true, opacity: 0.42, depthWrite: false }),
    )
    mesh.position.set(at.x, 0.26, at.z)
    mesh.name = 'cs-fire'
    this.deps.scene.add(mesh)
    this.fires.push({ at: new Vector3(at.x, 0.2, at.z), left: 7, tick: 0, mesh })
  }

  private updateFires(dt: number) {
    if (!this.fires.length) return
    for (const fire of this.fires) {
      fire.left -= dt
      fire.tick -= dt
      const pulse = 0.38 + 0.08 * Math.sin(fire.left * 14)
      const mat = fire.mesh.material as MeshBasicMaterial
      mat.opacity = pulse
      if (fire.tick <= 0) {
        fire.tick = 0.25
        for (const enemy of this.squad.members) {
          if (!enemy.alive || enemy.team !== 'red') continue
          if (distXZ(enemy.position, fire.at) <= 3.2) this.damage.applyDamage(enemy, 40 * 0.25, 'blue', this.deps.player)
        }
      }
    }
    for (let i = this.fires.length - 1; i >= 0; i--) {
      if (this.fires[i].left <= 0) {
        this.fires[i].mesh.removeFromParent()
        this.fires.splice(i, 1)
      }
    }
  }

  // ── Update ────────────────────────────────────────────────────────────────

  update(dt: number) {
    const nav = this.deps.getNav()
    const active = this.phase === 'active'
    this.squad.update(dt, nav, active)
    this.allies.update(dt, nav, active)
    this.updateFires(dt)

    if (this.phase === 'active') {
      this.roundClock += dt
      this.updateRound(dt)
      return
    }

    this.timer -= dt
    if (this.timer > 0) return
    if (this.phase === 'countdown') {
      this.banner = ''
      this.phase = 'active'
      this.timer = CS_TIMING.round
      this.onPhaseChange?.('active', false)
      return
    }
    if (this.phase === 'roundEnd') {
      const winner = matchWinner(this.blueScore, this.redScore, this.round, this.cfg.roundsToWin, CS_TIMING.halfRounds)
      if (winner) {
        this.banner = winner === 'blue' ? 'You win the match' : winner === 'red' ? 'You lost the match' : 'Draw'
        this.timer = 6
        this.phase = 'matchEnd'
        this.onPhaseChange?.('matchEnd', winner === 'blue')
      } else {
        this.round++
        this.startRound()
      }
      return
    }
    if (this.phase === 'matchEnd') {
      this.onMatchOver?.(this.blueScore > this.redScore)
    }
  }

  private updateRound(dt: number) {
    const player = this.deps.player
    const side = this.side
    this.timer -= dt

    // ── the player's team is attacking: plant ──
    if (!this.bombPlanted && side === 'T' && player.alive) {
      const site = this.siteAt(player.position)
      if (site && this.deps.isUseHeld()) {
        this.playerPlantProgress += dt
        if (this.playerPlantProgress >= CS_TIMING.plant) {
          const at = new Vector3(player.position.x, 0, player.position.z)
          this.plant(site, at, 'player')
        }
      } else if (this.playerPlantProgress > 0) {
        this.playerPlantProgress = 0
      }
    }

    // ── the bots are attacking: one of them plants when it stands on its site ──
    if (!this.bombPlanted && side === 'CT') {
      const planted = this.updateBotPlant(dt)
      if (planted) return
    }

    if (this.bombPlanted) {
      this.bombTimer -= dt
      // The player (CT) defuses.
      if (side === 'CT' && player.alive && distXZ(player.position, this.bombPos) <= DEFUSE_RADIUS && this.deps.isUseHeld()) {
        this.playerDefuseProgress += dt
        const need = this.loadout.kit ? CS_TIMING.defuseKit : CS_TIMING.defuse
        if (this.playerDefuseProgress >= need) {
          this.playerDefused = true
          this.endRound('blue', 'defuse')
          return
        }
      } else {
        this.playerDefuseProgress = 0
      }
      // A CT bot defuses.
      if (side === 'T') this.updateBotDefuse(dt)
      if (this.bombDefused) return
      if (this.bombTimer <= 0) {
        this.deps.onExplode?.(this.bombPos.clone())
        const tTeam = side === 'T' ? 'blue' : 'red'
        this.endRound(tTeam, 'bomb')
        return
      }
    }

    // ── round end by elimination or time ──
    const blue = this.aliveBlue
    const red = this.aliveRed
    if (!this.bombPlanted) {
      if (red === 0) { this.endRound('blue', 'elim'); return }
      if (blue === 0) { this.endRound('red', 'elim'); return }
      if (side === 'T' && !player.alive) { this.endRound('red', 'elim'); return }
      if (this.timer <= 0) {
        this.endRound(side === 'CT' ? 'blue' : 'red', 'time')
        return
      }
    } else {
      const ctTeam = side === 'T' ? 'red' : 'blue'
      const ctAlive = ctTeam === 'red' ? red : blue
      const tTeam = ctTeam === 'red' ? 'blue' : 'red'
      if (ctAlive === 0) { this.endRound(tTeam, 'elim'); return }
    }
  }

  private bombDefused = false

  private updateBotPlant(dt: number): boolean {
    let planter: Enemy | null = null
    for (const enemy of this.squad.members) {
      if (!enemy.alive) continue
      const site = this.botSites.get(enemy)
      if (!site) continue
      const s = this.siteCenter(site)
      const r = (this.csLayout?.sites[site].r ?? 5) - 0.5
      if (distXZ(enemy.position, s) <= r) { planter = enemy; break }
    }
    if (!planter) {
      this.botPlantTimer = 0
      this.botPlantBy = null
      return false
    }
    if (this.botPlantBy !== planter) {
      this.botPlantBy = planter
      this.botPlantTimer = 0
    }
    this.botPlantTimer += dt
    if (this.botPlantTimer >= BOT_PLANT_TIME) {
      const site = this.botSites.get(planter) ?? 'A'
      const at = new Vector3(planter.position.x, 0, planter.position.z)
      this.plant(site, at, 'bots')
      return true
    }
    return false
  }

  private updateBotDefuse(dt: number) {
    let near: Enemy | null = null
    for (const enemy of this.squad.members) {
      if (!enemy.alive) continue
      if (distXZ(enemy.position, this.bombPos) <= BOT_DEFUSE_RADIUS) { near = enemy; break }
    }
    if (!near) {
      this.botDefuser = null
      this.botDefuseProgress = 0
      return
    }
    if (this.botDefuser !== near) {
      this.botDefuser = near
      this.botDefuseProgress = 0
    }
    this.botDefuseProgress += dt
    if (this.botDefuseProgress >= CS_TIMING.defuse) {
      this.bombDefused = true
      this.endRound('red', 'defuse')
    }
  }

  private endRound(winner: 'blue' | 'red', kind: RoundWinKind) {
    if (this.phase !== 'active') return
    const side = this.side
    const won = winner === 'blue'
    if (won) {
      this.blueScore++
      this.money += roundWinReward(kind)
      if (kind === 'defuse' && this.playerDefused) this.money += CS_ECON.defuseReward
    } else {
      this.redScore++
      this.money += lossBonus(this.losses)
      // The T side keeps a little for planting even when the bomb was defused.
      if (side === 'T' && this.bombPlanted && kind === 'defuse') this.money += CS_ECON.plantedButDefused
    }
    this.money = clampMoney(this.money)
    this.losses = nextLosses(this.losses, won)
    this.survivedLastRound = this.deps.player.alive
    const sideName = (team: 'blue' | 'red') => {
      const isT = (team === 'blue') === (side === 'T')
      return isT ? 'Terrorists' : 'Counter-Terrorists'
    }
    const how = kind === 'bomb' ? ' — bomb exploded' : kind === 'defuse' ? ' — bomb defused' : kind === 'time' ? ' — time ran out' : ' — eliminated'
    const text = `${sideName(winner)} win the round${how}`
    this.lastRound = { winner, kind, text }
    this.banner = text
    this.phase = 'roundEnd'
    this.timer = CS_TIMING.roundEnd
    this.onPhaseChange?.('roundEnd', won)
    dlog(`[CS] ${text} money=${this.money} score ${this.blueScore}-${this.redScore}`)
  }

  /** A kill by the player: the weapon's CS kill award. */
  onPlayerKill() {
    const reward = killRewardFor(this.deps.logic.current)
    this.money = clampMoney(this.money + reward)
  }

  dispose() {
    this.squad.clear()
    this.allies.clear()
    this.removeBomb()
    this.markers.removeFromParent()
    for (const fire of this.fires) fire.mesh.removeFromParent()
    this.fires.length = 0
  }
}

