// STRIKE 3D — automated smoke test on the built game (headless Chrome + SwiftShader).
// Loads the Arabic menu, starts Team deathmatch on the Beirut map, checks the HUD and
// movement, saves screenshots to tests_shots/, writes smoke_report.json, and makes the
// Beirut menu preview image (public/assets/maps/previews/beirut.webp).
import fs from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const ROOT = process.env.RND_ROOT || process.cwd()
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8124/'
const SHOTS = path.join(ROOT, 'tests_shots')
const REPORT = path.join(ROOT, 'smoke_report.json')
const PREVIEW = path.join(ROOT, 'public', 'assets', 'maps', 'previews', 'beirut.webp')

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
  console.log(`SMOKE ${name}: ${ok ? 'PASS' : 'FAIL'} ${JSON.stringify(detail).slice(0, 400)}`)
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

async function openPage(url, { width, height, mobile = false, language = 'ar-LB' } = {}) {
  const page = await browser.newPage()
  await page.setViewport({ width, height, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile })
  const errors = []
  page.on('console', (message) => { if (message.type() === 'error') errors.push('console: ' + message.text()) })
  page.on('pageerror', (error) => errors.push('pageerror: ' + error.message))
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText ?? ''
    if (!/ERR_ABORTED/.test(failure)) errors.push('requestfailed: ' + request.url() + ' ' + failure)
  })
  await page.evaluateOnNewDocument((lang) => {
    Object.defineProperty(navigator, 'language', { get: () => lang })
    Object.defineProperty(navigator, 'languages', { get: () => [lang, 'en'] })
  }, language)
  await page.goto(url, { waitUntil: 'load', timeout: 180000 })
  return { page, errors }
}

async function shot(page, name) {
  const file = path.join(SHOTS, `${name}.jpg`)
  await page.screenshot({ path: file, type: 'jpeg', quality: 86 })
  report.shots.push(name + '.jpg')
}

const waitGame = async (page, timeout = 420000) => {
  await page.waitForFunction(
    () => window.__game && !window.__game.mapMenu.isOpen() && document.getElementById('loading')?.style.display === 'none',
    { timeout, polling: 500 },
  )
}

// ── 1. Arabic menu and a Team deathmatch on Beirut ─────────────────────────

const { page, errors } = await openPage(`${BASE}index.html`, { width: 1280, height: 576 })
try {
  await page.waitForSelector('#map-menu:not(.hidden) .game-title', { timeout: 240000 })
  const menu = await page.evaluate(() => ({
    title: document.title,
    heading: document.querySelector('.game-title')?.textContent ?? '',
    lang: document.documentElement.lang,
    arabic: document.body.classList.contains('lang-ar'),
    text: document.getElementById('map-menu')?.innerText ?? '',
    maps: [...document.querySelectorAll('.map-tile')].map((tile) => tile.dataset.map),
  }))
  check('menu_ar', menu.title.includes('STRIKE 3D') && menu.heading.trim() === 'STRIKE 3D' && menu.lang === 'ar' && menu.arabic
    && menu.text.includes('العب') && menu.text.includes('الإعدادات') && menu.maps.includes('beirut'),
  { title: menu.title, heading: menu.heading, lang: menu.lang, arabic: menu.arabic, maps: menu.maps })
  await sleep(800)
  await shot(page, '01_menu_ar')

  // Play → Team deathmatch → Beirut → Start
  await page.evaluate(() => document.querySelector('.menu-item[data-opens="play"]')?.click())
  await page.waitForFunction(() => document.querySelector('#map-menu')?.dataset.screen === 'play', { timeout: 20000 })
  await page.evaluate(() => {
    const modes = document.querySelectorAll('.mode-button')
    modes[1]?.click()
  })
  await sleep(300)
  await page.evaluate(() => document.querySelector('.map-tile[data-map="beirut"]')?.click())
  await sleep(300)
  const picked = await page.evaluate(() => ({
    mode: [...document.querySelectorAll('.mode-button')].findIndex((b) => b.getAttribute('aria-pressed') === 'true'),
    map: document.querySelector('.map-name')?.textContent ?? '',
    tileShown: !document.querySelector('.map-tile[data-map="beirut"]')?.classList.contains('hidden'),
  }))
  check('play_screen', picked.mode === 1 && picked.tileShown && (picked.map.includes('بيروت') || picked.map.includes('Beirut')), picked)
  await shot(page, '02_play_ar')

  await page.evaluate(() => document.querySelector('.start-button')?.click())
  await waitGame(page)
  await sleep(1500)

  const game = await page.evaluate(() => {
    const g = window.__game
    const match = g.getMatch()
    const pos = g.player.position
    return {
      mode: match?.state?.mode ?? match?.mode ?? null,
      phase: match?.state?.phase ?? null,
      cam: g.cam.mode,
      pos: { x: +pos.x.toFixed(2), y: +pos.y.toFixed(2), z: +pos.z.toFixed(2) },
      ammo: g.logic.loaded?.[g.logic.current] ?? null,
      weapon: g.logic.current,
      loadingHidden: document.getElementById('loading')?.style.display === 'none',
    }
  })
  check('game_started', game.mode === 'tdm' && game.loadingHidden && Number.isFinite(game.pos.x) && !!game.weapon, game)
  await shot(page, '03_beirut_fp')

  // Third person view (the soldier's back)
  await page.evaluate(() => window.__game.cam.toggleMode())
  await sleep(900)
  const third = await page.evaluate(() => window.__game.cam.mode)
  check('third_person', third === 'TPP', { cam: third })
  await shot(page, '04_beirut_tpp')

  // Wait for the round to go live, then walk forward and fire.
  await page.waitForFunction(() => window.__game.getMatch()?.state?.phase === 'active', { timeout: 60000, polling: 250 }).catch(() => {})
  const before = await page.evaluate(() => ({ ...window.__game.player.position }))
  await page.evaluate(() => { window.__game.input.press('KeyW') })
  await sleep(2200)
  await page.evaluate(() => { window.__game.input.release('KeyW') })
  const moved = await page.evaluate(() => ({ ...window.__game.player.position }))
  const distance = Math.hypot(moved.x - before.x, moved.z - before.z)
  check('walk', distance > 0.05, { distance: +distance.toFixed(2) })

  const ammo0 = await page.evaluate(() => window.__game.logic.loaded[window.__game.logic.current])
  await page.evaluate(() => { window.__game.input.lmb = true })
  await sleep(1500)
  await page.evaluate(() => { window.__game.input.lmb = false })
  const ammo1 = await page.evaluate(() => window.__game.logic.loaded[window.__game.logic.current])
  check('fire', typeof ammo0 === 'number' && ammo1 < ammo0, { before: ammo0, after: ammo1 })
  await shot(page, '05_beirut_fight')

  const realErrors = errors.filter((line) => !/favicon/i.test(line))
  check('no_errors', realErrors.length === 0, { errors: realErrors.slice(0, 5) })
} catch (error) {
  check('main_flow', false, { error: String(error) })
  await shot(page, '99_error').catch(() => {})
} finally {
  await page.close()
}

// ── 2. English menu (a device set to English) ──────────────────────────────

try {
  const english = await openPage(`${BASE}index.html?lang=en`, { width: 1280, height: 576, language: 'en-US' })
  try {
    await english.page.waitForSelector('#map-menu:not(.hidden) .game-title', { timeout: 240000 })
    const info = await english.page.evaluate(() => ({
      text: document.getElementById('map-menu')?.innerText ?? '',
      arabic: document.body.classList.contains('lang-ar'),
    }))
    check('menu_en', !info.arabic && info.text.includes('Play') && info.text.includes('Settings'), { arabic: info.arabic })
    await sleep(600)
    await shot(english.page, '06_menu_en')
  } finally {
    const realErrors = english.errors.filter((line) => !/favicon/i.test(line))
    check('menu_en_no_errors', realErrors.length === 0, { errors: realErrors.slice(0, 5) })
    await english.page.close()
  }
} catch (error) {
  check('menu_en', false, { error: String(error) })
}

// ── 3. Beirut preview picture (?map=beirut&tdm=4) ───────────────────────────

try {
  const preview = await openPage(`${BASE}index.html?map=beirut&tdm=4&weather=day`, { width: 1280, height: 720 })
  try {
    await waitGame(preview.page)
    await sleep(2500)
    const client = await preview.page.createCDPSession()
    const { data } = await client.send('Page.captureScreenshot', { format: 'webp', quality: 82 })
    fs.mkdirSync(path.dirname(PREVIEW), { recursive: true })
    fs.writeFileSync(PREVIEW, Buffer.from(data, 'base64'))
    await shot(preview.page, '07_beirut_preview')
    const ok = await preview.page.evaluate(() => !!window.__game.getMatch())
    check('beirut_preview', ok && fs.statSync(PREVIEW).size > 8000, { bytes: fs.statSync(PREVIEW).size })
  } finally {
    await preview.page.close()
  }
} catch (error) {
  check('beirut_preview', false, { error: String(error) })
}

// ── 4. Phone layout (touch controls, menu fits) ─────────────────────────────

try {
  const phone = await openPage(`${BASE}index.html`, { width: 844, height: 390, mobile: true, language: 'ar-LB' })
  try {
    await phone.page.waitForSelector('#map-menu:not(.hidden) .game-title', { timeout: 240000 })
    const screen = await phone.page.evaluate(() => ({
      title: document.querySelector('.game-title')?.getBoundingClientRect().toJSON(),
      play: document.querySelector('.menu-item[data-opens="play"]')?.getBoundingClientRect().toJSON(),
      touch: document.documentElement.classList.contains('is-touch'),
      viewport: { w: window.innerWidth, h: window.innerHeight },
    }))
    const fits = screen.title && screen.title.left >= 0 && screen.title.right <= screen.viewport.w + 1
      && screen.play && screen.play.bottom <= screen.viewport.h + 1
    check('phone_menu', fits, { touch: screen.touch, title: screen.title, play: screen.play })
    await sleep(600)
    await shot(phone.page, '08_menu_phone')
  } finally {
    await phone.page.close()
  }
} catch (error) {
  check('phone_menu', false, { error: String(error) })
}

await browser.close()
fs.writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n')
console.log(report.ok ? 'SMOKE: ALL PASS' : 'SMOKE: FAILURES')
process.exit(report.ok ? 0 : 1)
