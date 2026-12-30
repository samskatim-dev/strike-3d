// STRIKE 3D — smoke test for the Arab roster: five characters from five
// countries in the loadout (3D preview, local outfit, perk, coins/achievement
// lock), the coins earned in play, and the country teams and bot names in a
// real match. Writes tests_shots/16_roster_*.jpg + 17_roster_match.jpg and
// smoke_roster_report.json. Arabic UI (ar-LB) in headless Chrome.
import fs from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const ROOT = process.env.RND_ROOT || process.cwd()
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8124/'
const SHOTS = path.join(ROOT, 'tests_shots')
const REPORT = path.join(ROOT, 'smoke_roster_report.json')

const ROSTER = {
  syrian: { name: 'خالد الشامي', country: 'سوريا', flag: '🇸🇾', base: 'ranger' },
  lebanese: { name: 'جاد البيروتي', country: 'لبنان', flag: '🇱🇧', base: 'breacher' },
  saudi: { name: 'فهد النجدي', country: 'السعودية', flag: '🇸🇦', base: 'scout' },
  egyptian: { name: 'عمرو الصعيدي', country: 'مصر', flag: '🇪🇬', base: 'ranger' },
  moroccan: { name: 'يوسف المراكشي', country: 'المغرب', flag: '🇲🇦', base: 'breacher' },
}
const ORDER = ['syrian', 'lebanese', 'saudi', 'egyptian', 'moroccan']
const SYRIAN_BOTS = ['Omar Al-Dimashqi', 'Yazan Al-Halabi', 'Nizar Al-Homsi', 'Sami Al-Shami']

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function chromePath() {
  const candidates = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium-browser', '/usr/bin/chromium', '/opt/google/chrome/chrome']
  for (const candidate of candidates) if (candidate && fs.existsSync(candidate)) return candidate
  throw new Error('Chrome not found — set CHROME_PATH')
}

fs.mkdirSync(SHOTS, { recursive: true })
const report = { when: new Date().toISOString(), ok: true, tests: {}, shots: [] }

function check(name, ok, detail) {
  report.tests[name] = { ok: !!ok, ...detail }
  if (!ok) report.ok = false
  console.log(`SMOKE-ROSTER ${name}: ${ok ? 'PASS' : 'FAIL'} ${JSON.stringify(detail).slice(0, 600)}`)
}

const browser = await puppeteer.launch({
  executablePath: chromePath(),
  headless: 'new',
  args: [
    '--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--enable-webgl', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
  ],
})

const ignore = (line) => /favicon/i.test(line) || /assets\/maps\/previews\//i.test(line)

async function openPage(url, { width = 1280, height = 720, language = 'ar-LB', clear = false } = {}) {
  const page = await browser.newPage()
  await page.setViewport({ width, height, deviceScaleFactor: 1 })
  const errors = []
  page.on('console', (message) => { if (message.type() === 'error') errors.push('console: ' + message.text()) })
  page.on('pageerror', (error) => errors.push('pageerror: ' + error.message))
  await page.evaluateOnNewDocument((lang, wipe) => {
    Object.defineProperty(navigator, 'language', { get: () => lang })
    Object.defineProperty(navigator, 'languages', { get: () => [lang, 'en'] })
    // The first page starts from a clean profile; the match page keeps what it unlocked.
    if (wipe) {
      try {
        localStorage.removeItem('strike3d:profile')
        localStorage.removeItem('strike3d:roster')
      } catch { /* private window */ }
    }
  }, language, clear)
  await page.goto(url, { waitUntil: 'load', timeout: 180000 })
  return { page, errors }
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(SHOTS, `${name}.jpg`), type: 'jpeg', quality: 86 })
  report.shots.push(`${name}.jpg`)
}

const readCards = (page) => page.evaluate(() => Array.from(document.querySelectorAll('.roster-card')).map((card) => ({
  id: card.dataset.roster,
  text: card.innerText.replace(/\s+/g, ' ').trim(),
  name: (card.querySelector('.roster-name') || {}).textContent || '',
  country: (card.querySelector('.roster-country') || {}).textContent || '',
  perk: (card.querySelector('.roster-perk') || {}).textContent || '',
  state: (card.querySelector('.roster-state') || {}).textContent || '',
  selected: card.getAttribute('aria-pressed') === 'true',
  locked: card.classList.contains('is-locked'),
  achievement: card.classList.contains('is-achievement'),
})))

// ── 1. Loadout: the five characters, their countries, perks and locks ───────
try {
  const { page, errors } = await openPage(`${BASE}index.html`, { width: 1280, height: 720, clear: true })
  try {
    await page.waitForSelector('#map-menu:not(.hidden) .game-title', { timeout: 240000 })
    await page.click('#map-menu .home-screen [data-opens="loadout"]')
    await page.waitForSelector('.loadout-screen:not(.hidden) .roster-card', { timeout: 60000 })
    await sleep(400)

    const cards = await readCards(page)
    const byId = Object.fromEntries(cards.map((c) => [c.id, c]))
    const namesOk = ORDER.every((id) => byId[id] && byId[id].name.includes(ROSTER[id].name) && byId[id].country.includes(ROSTER[id].country))
    const flagsOk = await page.evaluate((flags) => flags.every((flag, i) => {
      const card = document.querySelectorAll('.roster-card')[i]
      return card && card.querySelector('.roster-flag')?.textContent === flag
    }), ORDER.map((id) => ROSTER[id].flag))
    const lockOk = byId.syrian && byId.lebanese && !byId.syrian.locked && !byId.lebanese.locked
      && byId.saudi?.locked && byId.saudi.state.includes('300')
      && byId.egyptian?.locked && byId.egyptian.achievement && byId.egyptian.state.includes('إنجاز')
      && byId.moroccan?.locked && byId.moroccan.state.includes('500')
    const selectedOk = cards.filter((c) => c.selected).length === 1 && byId.syrian.selected
    const title = await page.evaluate(() => ({
      heading: document.querySelector('.roster-title')?.innerText.replace(/\s+/g, ' ').trim() || '',
      coins: document.querySelector('.roster-coins-value')?.textContent || '',
      detail: document.querySelector('.roster-detail')?.innerText.replace(/\s+/g, ' ').trim() || '',
    }))
    check('roster_cards', cards.length === 5 && namesOk && flagsOk && lockOk && selectedOk, { cards, title })
    check('roster_title_ar', title.heading.includes('الشخصيات العربية') && title.coins === '0' && title.detail.includes('خالد الشامي'), title)

    // Locked by coins: a click with no coins opens nothing.
    await page.click('.roster-card[data-roster="saudi"]')
    await sleep(300)
    let after = Object.fromEntries((await readCards(page)).map((c) => [c.id, c]))
    const stayedLocked = after.saudi.locked && !after.saudi.selected && after.syrian.selected

    // With 300 coins a click buys it and picks it.
    await page.evaluate(() => window.__game.roster.grantCoins(300))
    await page.click('.roster-card[data-roster="saudi"]')
    await sleep(400)
    after = Object.fromEntries((await readCards(page)).map((c) => [c.id, c]))
    let snap = await page.evaluate(() => window.__game.roster.snapshot())
    const boughtOk = !after.saudi.locked && after.saudi.selected && snap.coins === 0 && snap.unlocked.includes('saudi')

    // Not enough for Morocco, then enough.
    await page.evaluate(() => window.__game.roster.grantCoins(50))
    await page.click('.roster-card[data-roster="moroccan"]')
    await sleep(300)
    after = Object.fromEntries((await readCards(page)).map((c) => [c.id, c]))
    const shortOk = after.moroccan.locked && !after.moroccan.selected
    await page.evaluate(() => window.__game.roster.grantCoins(450))
    await page.click('.roster-card[data-roster="moroccan"]')
    await sleep(400)
    after = Object.fromEntries((await readCards(page)).map((c) => [c.id, c]))
    snap = await page.evaluate(() => window.__game.roster.snapshot())
    const boughtMoroccan = !after.moroccan.locked && after.moroccan.selected && snap.coins === 0
    check('roster_coins', stayedLocked && boughtOk && shortOk && boughtMoroccan, { stayedLocked, boughtOk, shortOk, boughtMoroccan, coins: snap.coins })

    // Egyptian: locked until 10 kills; the 10th opens it.
    const beforeKills = await page.evaluate(() => ({ egyptian: window.__game.roster.snapshot().slots.find((s) => s.id === 'egyptian') }))
    await page.evaluate(() => { for (let i = 0; i < 10; i++) window.__game.roster.kill(i % 2 === 0) })
    snap = await page.evaluate(() => window.__game.roster.snapshot())
    await page.click('.roster-card[data-roster="egyptian"]')
    await sleep(400)
    after = Object.fromEntries((await readCards(page)).map((c) => [c.id, c]))
    const achievementOk = beforeKills.egyptian && beforeKills.egyptian.unlocked === false
      && snap.unlocked.includes('egyptian') && snap.kills === 10 && !after.egyptian.locked && after.egyptian.selected
    check('roster_achievement', achievementOk, {
      before: beforeKills.egyptian.unlocked, kills: snap.kills, coins: snap.coins, unlocked: snap.unlocked, egyptian: after.egyptian,
    })

    // ── 2. Every character on the 3D turntable: outfit, head cloth and a shot ─
    for (const id of ORDER) {
      await page.click(`.roster-card[data-roster="${id}"]`)
      await page.waitForFunction((rosterId, base) => {
        const preview = window.__game.mapMenu.preview
        return preview && preview.roster === rosterId && preview.currentId === base && !!preview.current
      }, { timeout: 240000, polling: 200 }, id, ROSTER[id].base)
      await sleep(1200)
      const look = await page.evaluate(() => {
        const model = window.__game.mapMenu.preview.current
        let headCloths = 0
        let clothMeshes = 0
        let cloak = false
        model.traverse((node) => {
          if (node.name === 'skin-head-cloth') headCloths++
          if (node.name === 'roster-cloak') cloak = true
          const material = node.material
          const mats = Array.isArray(material) ? material : material ? [material] : []
          if (node.isMesh && mats.some((m) => m.userData && m.userData.rosterOwned)) clothMeshes++
        })
        const selected = document.querySelector('.roster-card.is-selected')?.dataset.roster || ''
        const detail = document.querySelector('.roster-detail')?.innerText.replace(/\s+/g, ' ').trim() || ''
        return { headCloths, clothMeshes, cloak, selected, detail }
      })
      await shot(page, `16_roster_${id}`)
      check(`roster_look_${id}`, look.headCloths === 1 && look.clothMeshes >= 2 && look.selected === id
        && look.detail.includes(ROSTER[id].name) && (id === 'saudi' ? look.cloak : !look.cloak), look)
    }
    // Leave the Egyptian picked for the match page below (its perk is +15 health).
    await page.click('.roster-card[data-roster="egyptian"]')
    await page.waitForFunction(() => window.__game.mapMenu.preview.roster === 'egyptian', { timeout: 60000, polling: 200 })
    await sleep(800)
    await shot(page, '16_roster_loadout')
    const real = errors.filter((l) => !ignore(l))
    check('roster_no_errors', real.length === 0, { errors: real.slice(0, 5) })
  } finally {
    await page.close()
  }
} catch (error) {
  check('roster_loadout', false, { error: String(error && error.stack || error) })
}

// ── 3. In a match: the player's character and perk, the countries and bots ──
try {
  const { page, errors } = await openPage(`${BASE}index.html?map=beirut&tdm=4&weather=day`, { width: 1024, height: 576 })
  try {
    await page.waitForFunction(
      () => window.__game && !window.__game.mapMenu.isOpen() && document.getElementById('loading')?.style.display === 'none',
      { timeout: 420000, polling: 500 },
    )
    await sleep(1500)
    const info = await page.evaluate(() => {
      const game = window.__game
      const snap = game.roster.snapshot()
      let headCloths = 0
      let clothMeshes = 0
      game.character.object.traverse((node) => {
        if (node.name === 'skin-head-cloth') headCloths++
        const material = node.material
        const mats = Array.isArray(material) ? material : material ? [material] : []
        if (node.isMesh && mats.some((m) => m.userData && m.userData.rosterOwned)) clothMeshes++
      })
      const squad = game.getSquad()
      const bots = (squad?.members || []).map((enemy) => {
        let botHeads = 0
        let botCloth = 0
        enemy.rig?.object?.traverse((node) => {
          if (node.name === 'skin-head-cloth') botHeads++
          const material = node.material
          const mats = Array.isArray(material) ? material : material ? [material] : []
          if (node.isMesh && mats.some((m) => m.userData && m.userData.rosterOwned)) botCloth++
        })
        return { name: enemy.name, team: enemy.team, botHeads, botCloth }
      })
      return {
        roster: snap.roster,
        maxHp: game.player.maxHp,
        hp: game.player.hp,
        teams: game.roster.teams(),
        labels: { blue: game.roster.teamLabel('blue'), red: game.roster.teamLabel('red') },
        headCloths, clothMeshes, bots,
      }
    })
    const teamsOk = info.teams.blue === 'lebanese' && info.teams.red === 'syrian'
      && info.labels.blue === 'Team Lebanon' && info.labels.red === 'Team Syria'
    const playerOk = info.roster === 'egyptian' && info.maxHp === 115 && info.headCloths === 1 && info.clothMeshes >= 2
    const botsOk = info.bots.length === 4 && info.bots.every((b) => SYRIAN_BOTS.includes(b.name) && b.team === 'red' && b.botHeads === 1 && b.botCloth >= 2)
    check('roster_match', teamsOk && playerOk && botsOk, info)
    await shot(page, '17_roster_match')
    const real = errors.filter((l) => !ignore(l))
    check('roster_match_no_errors', real.length === 0, { errors: real.slice(0, 5) })
  } finally {
    await page.close()
  }
} catch (error) {
  check('roster_match', false, { error: String(error && error.stack || error) })
}

await browser.close()
fs.writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n')
console.log(report.ok ? 'SMOKE-ROSTER: ALL PASS' : 'SMOKE-ROSTER: FAILURES')
process.exit(report.ok ? 0 : 1)
