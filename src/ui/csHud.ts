// STRIKE 3D — the Counter-Strike mode's screen furniture: round score, clock,
// money, the plant / defuse prompt and bar, the flashbang white-out, and the
// shop (B). Plain DOM over the canvas so it works on a phone too.
import type { CsState } from '../modes/CsMatch'
import type { CsItem } from '../weapon/csWeapons'
import { teamLabel } from '../character/roster'

const STYLE_ID = 'cs-hud-style'
const CSS = `
#cs-hud { position: fixed; inset: 0; pointer-events: none; z-index: 4; font: 13px/1.3 system-ui, -apple-system, sans-serif; color: #eef4fb; display: none; }
#cs-hud.on { display: block; }
#cs-top { position: absolute; top: 10px; left: 50%; transform: translateX(-50%); display: flex; gap: 10px; align-items: center; padding: 6px 12px; background: rgba(8, 11, 16, 0.72); border: 1px solid rgba(255,255,255,0.12); border-radius: 10px; font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 15px; font-weight: 600; white-space: nowrap; }
#cs-top .t { color: #ffb15c; } #cs-top .ct { color: #7cc0ff; } #cs-top .clock { color: #fff; min-width: 58px; text-align: center; }
#cs-top .bomb { color: #ff5a4a; }
#cs-money { position: absolute; left: 14px; bottom: 52px; padding: 4px 9px; background: rgba(8, 11, 16, 0.66); border-radius: 8px; font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 16px; font-weight: 700; color: #9be08a; white-space: nowrap; }
#cs-side { position: absolute; left: 14px; bottom: 86px; padding: 3px 8px; background: rgba(8, 11, 16, 0.6); border-radius: 8px; font-size: 12px; color: #cfdceb; white-space: nowrap; }
#cs-prompt { position: absolute; left: 50%; bottom: 118px; transform: translateX(-50%); padding: 6px 12px; background: rgba(8, 11, 16, 0.74); border-radius: 8px; font-size: 14px; white-space: nowrap; display: none; }
#cs-bar { position: absolute; left: 50%; bottom: 98px; width: 180px; height: 6px; margin-left: -90px; background: rgba(255,255,255,0.16); border-radius: 4px; overflow: hidden; display: none; }
#cs-bar i { display: block; height: 100%; width: 0%; background: #ffb15c; }
#cs-buy-btn { position: absolute; right: 16px; bottom: 150px; pointer-events: auto; padding: 9px 12px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.25); background: rgba(44, 110, 168, 0.82); color: #fff; font: 600 13px system-ui, sans-serif; display: none; }
#cs-flash { position: fixed; inset: 0; background: #fff; opacity: 0; pointer-events: none; z-index: 6; }
#cs-buy { position: fixed; inset: 0; z-index: 12; display: none; align-items: center; justify-content: center; background: rgba(5, 8, 12, 0.78); }
#cs-buy.on { display: flex; }
#cs-buy .panel { width: min(760px, 94vw); max-height: 88vh; overflow-y: auto; background: #101821; border: 1px solid #26384b; border-radius: 12px; padding: 14px 16px 18px; }
#cs-buy h2 { margin: 0 0 4px; font-size: 18px; }
#cs-buy .sub { margin: 0 0 10px; color: #97abc0; font-size: 12px; }
#cs-buy .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(168px, 1fr)); gap: 8px; }
#cs-buy button.item { text-align: left; padding: 8px 10px; border-radius: 8px; border: 1px solid #2a3a4d; background: #16202b; color: #e8f0f8; cursor: pointer; font: 12px/1.35 system-ui, sans-serif; }
#cs-buy button.item:hover { border-color: #4d7ea8; background: #1a2836; }
#cs-buy button.item b { display: block; font-size: 13px; }
#cs-buy button.item span { color: #9fb6cc; }
#cs-buy button.item i { color: #9be08a; font-style: normal; float: right; }
`

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  document.head.append(style)
}

const clock = (seconds: number) => {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export class CsHud {
  private readonly root: HTMLDivElement
  private readonly top: HTMLDivElement
  private readonly money: HTMLDivElement
  private readonly side: HTMLDivElement
  private readonly prompt: HTMLDivElement
  private readonly bar: HTMLDivElement
  private readonly barFill: HTMLElement
  private readonly buyBtn: HTMLButtonElement
  private readonly flashEl: HTMLDivElement
  private flash = 0

  constructor(onOpenBuy: () => void) {
    ensureStyle()
    this.root = document.createElement('div')
    this.root.id = 'cs-hud'
    this.top = document.createElement('div')
    this.top.id = 'cs-top'
    this.money = document.createElement('div')
    this.money.id = 'cs-money'
    this.side = document.createElement('div')
    this.side.id = 'cs-side'
    this.prompt = document.createElement('div')
    this.prompt.id = 'cs-prompt'
    this.bar = document.createElement('div')
    this.bar.id = 'cs-bar'
    this.barFill = document.createElement('i')
    this.bar.append(this.barFill)
    this.buyBtn = document.createElement('button')
    this.buyBtn.id = 'cs-buy-btn'
    this.buyBtn.type = 'button'
    this.buyBtn.textContent = 'BUY [B]'
    const openBuy = (event: Event) => {
      event.preventDefault()
      onOpenBuy()
    }
    this.buyBtn.addEventListener('click', openBuy)
    this.buyBtn.addEventListener('pointerdown', openBuy)
    this.flashEl = document.createElement('div')
    this.flashEl.id = 'cs-flash'
    this.root.append(this.top, this.money, this.side, this.prompt, this.bar, this.buyBtn)
    document.body.append(this.root, this.flashEl)
  }

  /** A flashbang went off in front of the player (0..1). */
  bang(power: number) {
    this.flash = Math.max(this.flash, Math.max(0.1, Math.min(1, power)))
  }

  update(cs: CsState['cs'] | null, dt: number) {
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 0.55)
      this.flashEl.style.opacity = String(this.flash * 0.92)
    } else if (this.flashEl.style.opacity !== '0') {
      this.flashEl.style.opacity = '0'
    }
    if (!cs) {
      if (this.root.classList.contains('on')) this.root.classList.remove('on')
      return
    }
    if (!this.root.classList.contains('on')) this.root.classList.add('on')

    const clockText = cs.bomb.planted ? cs.bomb.timer : cs.timer
    const bomb = cs.bomb.planted ? `<span class="bomb">BOMB ${cs.bomb.site} ${clock(cs.bomb.timer)}s</span>` : ''
    const html = `<span class="t">T ${cs.scoreT}</span><span>—</span><span class="ct">${cs.scoreCT} CT</span><span>·</span><span>R${Math.min(cs.round, cs.halfRounds * 2)}/${cs.halfRounds * 2}</span><span class="clock">${clock(clockText)}</span>${bomb}`
    if (this.top.dataset.html !== html) {
      this.top.dataset.html = html
      this.top.innerHTML = html
    }
    const moneyText = `$${cs.money}`
    if (this.money.textContent !== moneyText) this.money.textContent = moneyText
    // Separate spans so the Arabic dictionary can translate each piece.
    const sideHtml = `<span>${cs.side === 'T' ? 'Terrorist' : 'Counter-Terrorist'}</span>${cs.kit ? ' · <span>kit</span>' : ''}`
      + ` · <span>${teamLabel('blue')}</span> <span>vs</span> <span>${teamLabel('red')}</span>`
      + ` · <span>you</span> ${cs.aliveYours} <span>vs</span> ${cs.aliveTheirs}`
    if (this.side.dataset.html !== sideHtml) {
      this.side.dataset.html = sideHtml
      this.side.innerHTML = sideHtml
    }

    const showPrompt = !!cs.prompt && cs.phase === 'live'
    this.prompt.style.display = showPrompt ? 'block' : 'none'
    if (showPrompt && this.prompt.textContent !== cs.prompt) this.prompt.textContent = cs.prompt

    const progress = cs.bomb.planted ? Math.max(cs.defuse.progress, cs.bomb.defuse / 10) : cs.plant.progress
    const showBar = progress > 0.001 && cs.phase === 'live'
    this.bar.style.display = showBar ? 'block' : 'none'
    if (showBar) {
      this.barFill.style.width = `${Math.round(Math.min(1, progress) * 100)}%`
      this.barFill.style.background = cs.bomb.planted ? '#7cc0ff' : '#ffb15c'
    }
    this.buyBtn.style.display = cs.canBuy && cs.phase === 'buy' ? 'block' : 'none'
  }
}

export interface BuyView {
  money: number
  side: 'T' | 'CT'
  canBuy: boolean
  items: CsItem[]
  owned: { primary: string | null; secondary: string; kit: boolean }
}

/** The shop: B toggles it during freeze time and the first 20 s of a round. */
export class CsBuyMenu {
  private readonly root: HTMLDivElement
  private readonly title: HTMLHeadingElement
  private readonly sub: HTMLParagraphElement
  private readonly grid: HTMLDivElement
  private view: BuyView | null = null
  private open_ = false

  constructor(private readonly onBuy: (id: string) => void, private readonly onClose: () => void) {
    ensureStyle()
    this.root = document.createElement('div')
    this.root.id = 'cs-buy'
    const panel = document.createElement('div')
    panel.className = 'panel'
    this.title = document.createElement('h2')
    this.sub = document.createElement('p')
    this.sub.className = 'sub'
    this.grid = document.createElement('div')
    this.grid.className = 'grid'
    panel.append(this.title, this.sub, this.grid)
    this.root.append(panel)
    this.root.addEventListener('click', (event) => {
      if (event.target === this.root) this.onClose()
    })
    window.addEventListener('keydown', (event) => {
      if (!this.open_) return
      if (event.code === 'Escape') {
        event.preventDefault()
        this.onClose()
      }
    })
    document.body.append(this.root)
  }

  isOpen(): boolean {
    return this.open_
  }

  open() {
    this.open_ = true
    this.root.classList.add('on')
    this.render()
  }

  close() {
    this.open_ = false
    this.root.classList.remove('on')
  }

  /** Called every frame with the latest money and side; redraws while open when something changed. */
  refresh(view: BuyView) {
    const before = this.view
    this.view = view
    if (!this.open_) return
    if (!before || before.money !== view.money || before.side !== view.side || before.owned.primary !== view.owned.primary || before.owned.secondary !== view.owned.secondary || before.canBuy !== view.canBuy) {
      this.render()
    }
  }

  private render() {
    const view = this.view
    if (!view) return
    this.title.textContent = `Buy — $${view.money}`
    this.sub.textContent = view.canBuy
      ? 'Freeze time / buy window. Click an item to buy it. B closes the shop.'
      : 'The buy time is over for this round.'
    this.grid.replaceChildren()
    for (const item of view.items) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'item'
      button.dataset.item = item.id
      const owned = (item.weapon && (item.weapon === view.owned.primary || item.weapon === view.owned.secondary)) || (item.slot === 'kit' && view.owned.kit)
      const stats = item.damage !== undefined
        ? `<span>${item.damage} dmg${item.mag ? ` · ${item.mag} rd` : ''} · kill $${item.killReward}</span>`
        : `<span>${item.slot === 'grenade' ? 'grenade' : 'defuse kit'}</span>`
      button.innerHTML = `<b>${item.name}${owned ? ' ✓' : ''}<i>$${item.price}</i></b>${stats}`
      button.disabled = !view.canBuy || item.price > view.money || !!owned
      button.addEventListener('click', () => {
        this.onBuy(item.id)
      })
      this.grid.append(button)
    }
  }
}
