// STRIKE 3D — smoke test for the Counter-Strike style mode (bomb defusal) on
// the two CS-style maps (Dust II and Mirage): the match boots with the right
// side, money and sites; the shop sells the right guns; a round is won by
// eliminating the other side; the bomb gets planted at A for $300. It also
// writes a real preview picture for each new map (public/assets/maps/previews/).
import fs from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const ROOT = process.env.RND_ROOT || process.cwd()
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8124/'
const SHOTS = path.join(ROOT, 'tests_shots')
const PREVIEWS = path.join(ROOT, 'public', 'assets', 'maps', 'previews')
const REPORT = path.join(ROOT, 'smoke_cs_report.json')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function chromePath() {
  const candidates = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium-browser', '/usr/bin/chromium', '/opt/google/chrome/chrome']
  for (const candidate of candidates) if (candidate && fs.existsSync(candidate)) return candidate
  throw new Error('Chrome not found — set CHROME_PATH')
}

fs.mkdirSync(SHOTS, { recursive: true })
fs.mkdirSync(PREVIEWS, { recursive: true })
const report = { when: new Date().toISOString(), ok: true, tests: {}, shots: [] }

function check(name, ok, detail) {
  report.tests[name] = { ok: !!ok, ...detail }
  if (!ok) report.ok = false
  console.log(`SMOKE-CS ${name}: ${ok ? 'PASS' : 'FAIL'} ${JSON.stringify(detail).slice(0, 600)}`)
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

async function openPage(url) {
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 })
  const errors = []
  page.on('console', (message) => { if (message.type() === 'error') errors.push('console: ' + message.text()) })
  page.on('pageerror', (error) => errors.push('pageerror: ' + error.message))
  await page.goto(url, { waitUntil: 'load', timeout: 180000 })
  return { page, errors }
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(SHOTS, `${name}.jpg`), type: 'jpeg', quality: 86 })
  report.shots.push(`${name}.jpg`)
}

const waitGame = async (page, timeout = 420000) => {
  await page.waitForFunction(
    () => window.__game && !window.__game.mapMenu.isOpen() && document.getElementById('loading')?.style.display === 'none',
    { timeout, polling: 500 },
  )
}

const csState = (page) => page.evaluate(() => {
  const m = window.__game.getMatch()
  const s = m?.state
  return s ? { mode: s.mode, round: s.round, phase: s.phase, cs: s.cs ?? null, botsTotal: s.botsTotal, botsAlive: s.botsAlive } : null
})

// ── 1. Dust II: boot, shop, a round win, plant at A ─────────────────────────
try {
  const { page, errors } = await openPage(`${BASE}index.html?map=dust2&cs=2&allies=1&csFreeze=2&weather=day`)
  try {
    await waitGame(page)
    await page.evaluate(() => { window.__game.input.engaged = true })
    await sleep(1200)

    const boot = await page.evaluate(() => {
      const m = window.__game.getMatch()
      const s = m?.state
      const names = []
      window.__game.scene.three.traverse((node) => { if (node.name && node.name.startsWith('cs-site')) names.push(node.name) })
      return {
        map: window.__game.scene.loadedMapId ?? null,
        mode: s?.mode, round: s?.round, phase: s?.phase, cs: s?.cs ?? null, botsTotal: s?.botsTotal,
        markers: names, hud: !!document.getElementById('cs-hud'),
      }
    })
    check('cs_dust2_load', boot.cs && boot.cs.side === 'T' && boot.round === 1 && boot.cs.money === 800
      && boot.botsTotal === 2 && boot.markers.includes('cs-site-A') && boot.markers.includes('cs-site-B') && boot.hud,
    { mode: boot.mode, round: boot.round, phase: boot.phase, money: boot.cs?.money, side: boot.cs?.side, botsTotal: boot.botsTotal, markers: boot.markers, hud: boot.hud })

    // Real preview picture for the map menu.
    const client = await page.createCDPSession()
    const { data } = await client.send('Page.captureScreenshot', { format: 'webp', quality: 82 })
    const preview = path.join(PREVIEWS, 'dust2.webp')
    fs.writeFileSync(preview, Buffer.from(data, 'base64'))
    await shot(page, '13_cs_dust2')

    // Shop: CT-only gun refused, Desert Eagle bought for $700, then too poor for an AWP.
    const shop = await page.evaluate(() => {
      const m = window.__game.getMatch()
      const logic = window.__game.logic
      const m4 = m.buy('m4a4')
      const deagle = m.buy('deagle')
      const awp = m.buy('awp')
      const s = m.state.cs
      return { m4, deagle, awp, money: s.money, loadout: s.loadout, current: logic.current, ownedDeagle: logic.owned.has('deagle') }
    })
    check('cs_buy', shop.m4 === false && shop.deagle === true && shop.awp === false && shop.money === 100
      && shop.loadout.secondary === 'deagle' && shop.current === 'deagle' && shop.ownedDeagle === true, shop)

    // Round won by eliminating the two defenders -> next round, +$3,250.
    await page.waitForFunction(() => window.__game.getMatch()?.state.cs.phase === 'live', { timeout: 240000, polling: 400 })
    await page.evaluate(() => {
      const m = window.__game.getMatch()
      for (const bot of [...m.squad.members]) bot.takeDamage(500, 'blue', window.__game.player)
    })
    await page.waitForFunction(() => {
      const s = window.__game.getMatch()?.state
      return s && s.cs.round === 2 && s.cs.phase === 'buy'
    }, { timeout: 240000, polling: 400 })
    const afterWin = await page.evaluate(() => window.__game.getMatch().state.cs)
    check('cs_round_elim', afterWin.scoreT === 1 && afterWin.scoreCT === 0 && afterWin.money === 100 + 3250 && afterWin.side === 'T',
      { scoreT: afterWin.scoreT, scoreCT: afterWin.scoreCT, money: afterWin.money, side: afterWin.side, round: afterWin.round })

    // Second round: stand on site A, hold E, the bomb is planted (+$300).
    await page.waitForFunction(() => window.__game.getMatch()?.state.cs.phase === 'live', { timeout: 240000, polling: 400 })
    await page.evaluate(() => { window.__game.player.teleport(21, 0.5, -9) })
    await sleep(600)
    const standing = await page.evaluate(() => {
      const s = window.__game.getMatch().state.cs
      return { plant: s.plant, prompt: s.prompt }
    })
    await page.evaluate(() => { window.__game.input.press('KeyE') })
    let planted = false
    try {
      await page.waitForFunction(() => window.__game.getMatch()?.state.cs.bomb.planted === true, { timeout: 240000, polling: 300 })
      planted = true
    } catch (e) {
      planted = false
    }
    await page.evaluate(() => { window.__game.input.release('KeyE') })
    const afterPlant = await page.evaluate(() => window.__game.getMatch().state.cs)
    check('cs_plant', planted && afterPlant.bomb.site === 'A' && afterPlant.money === 100 + 3250 + 300 && standing.plant.canPlant === true,
      { standing: { site: standing.plant.site, canPlant: standing.plant.canPlant, prompt: standing.prompt }, planted, bomb: afterPlant.bomb, money: afterPlant.money })
    await sleep(400)
    await shot(page, '14_cs_dust2_planted')

    const real = errors.filter((l) => !ignore(l))
    check('cs_dust2_errors', real.length === 0, { errors: real.slice(0, 5) })
  } finally {
    await page.close()
  }
} catch (error) {
  check('cs_dust2_load', false, { error: String(error) })
}

// ── 2. Mirage: loads with both sites and both spawn sides ───────────────────
try {
  const { page, errors } = await openPage(`${BASE}index.html?map=mirage&cs=1&allies=0&csFreeze=2&weather=day`)
  try {
    await waitGame(page)
    await page.evaluate(() => { window.__game.input.engaged = true })
    await sleep(1200)
    const info = await page.evaluate(() => {
      const m = window.__game.getMatch()
      const s = m?.state
      const names = []
      window.__game.scene.three.traverse((node) => { if (node.name && node.name.startsWith('cs-site')) names.push(node.name) })
      return { mode: s?.mode, cs: s?.cs ?? null, markers: names, botsTotal: s?.botsTotal }
    })
    check('cs_mirage_load', info.cs && info.cs.side === 'T' && info.cs.money === 800 && info.botsTotal === 1
      && info.markers.includes('cs-site-A') && info.markers.includes('cs-site-B'),
    { mode: info.mode, side: info.cs?.side, money: info.cs?.money, botsTotal: info.botsTotal, markers: info.markers })
    const client = await page.createCDPSession()
    const { data } = await client.send('Page.captureScreenshot', { format: 'webp', quality: 82 })
    fs.writeFileSync(path.join(PREVIEWS, 'mirage.webp'), Buffer.from(data, 'base64'))
    await shot(page, '15_cs_mirage')
    const real = errors.filter((l) => !ignore(l))
    check('cs_mirage_errors', real.length === 0, { errors: real.slice(0, 5) })
  } finally {
    await page.close()
  }
} catch (error) {
  check('cs_mirage_load', false, { error: String(error) })
}

await browser.close()
fs.writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n')
console.log(report.ok ? 'SMOKE-CS: ALL PASS' : 'SMOKE-CS: FAILURES')
process.exit(report.ok ? 0 : 1)
