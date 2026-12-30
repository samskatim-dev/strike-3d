// STRIKE 3D — smoke test for the five new Arab city maps, the defend mode and
// the local outfits. Runs on the built game in headless Chrome (SwiftShader),
// writes real preview pictures for the new maps into
// public/assets/maps/previews/ and screenshots into tests_shots/.
import fs from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const ROOT = process.env.RND_ROOT || process.cwd()
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8124/'
const SHOTS = path.join(ROOT, 'tests_shots')
const PREVIEWS = path.join(ROOT, 'public', 'assets', 'maps', 'previews')
const REPORT = path.join(ROOT, 'smoke_arabic_report.json')
const CITIES = { damascus: 'دمشق', amman: 'عمّان', cairo: 'القاهرة', riyadh: 'الرياض', casablanca: 'الدار البيضاء' }
const ALL_MAPS = ['beirut', ...Object.keys(CITIES)]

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
  console.log(`SMOKE-AR ${name}: ${ok ? 'PASS' : 'FAIL'} ${JSON.stringify(detail).slice(0, 500)}`)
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

async function openPage(url, { width = 1280, height = 720, language = 'ar-LB', skin = null } = {}) {
  const page = await browser.newPage()
  await page.setViewport({ width, height, deviceScaleFactor: 1 })
  const errors = []
  page.on('console', (message) => { if (message.type() === 'error') errors.push('console: ' + message.text()) })
  page.on('pageerror', (error) => errors.push('pageerror: ' + error.message))
  await page.evaluateOnNewDocument((lang, outfit) => {
    Object.defineProperty(navigator, 'language', { get: () => lang })
    Object.defineProperty(navigator, 'languages', { get: () => [lang, 'en'] })
    if (outfit) localStorage.setItem('fppandtpp:skin', outfit)
  }, language, skin)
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

// ── 1. The menu lists every city and the defend mode ────────────────────────
try {
  const { page, errors } = await openPage(`${BASE}index.html`, { width: 1280, height: 576 })
  try {
    await page.waitForSelector('#map-menu:not(.hidden) .game-title', { timeout: 240000 })
    await sleep(900)
    const menu = await page.evaluate(() => ({
      maps: [...document.querySelectorAll('.map-tile')].map((tile) => ({ id: tile.dataset.map, text: tile.innerText.trim() })),
      logo: (() => { const img = document.querySelector('.game-logo'); return img ? { w: img.naturalWidth, h: img.naturalHeight } : null })(),
      tagline: document.querySelector('.game-tagline')?.textContent ?? '',
      modes: [...document.querySelectorAll('.mode-button')].map((b) => b.innerText.split('\n')[0]),
    }))
    const listed = ALL_MAPS.every((id) => menu.maps.some((m) => m.id === id))
    const arabic = Object.entries(CITIES).every(([id, name]) => menu.maps.some((m) => m.id === id && m.text.includes(name)))
    check('menu_cities_ar', listed && arabic && menu.logo?.w > 0 && menu.tagline.includes('ساحة المعركة'), menu)
    await shot(page, '09_menu_cities')
    check('menu_cities_no_errors', errors.filter((l) => !ignore(l)).length === 0, { errors: errors.slice(0, 5) })
  } finally {
    await page.close()
  }
} catch (error) {
  check('menu_cities_ar', false, { error: String(error) })
}

// ── 2. Each new city loads in a real match and gets a preview picture ──────
for (const city of Object.keys(CITIES)) {
  const { page, errors } = await openPage(`${BASE}index.html?map=${city}&tdm=4&weather=day`, { width: 1280, height: 720 })
  try {
    await waitGame(page)
    await sleep(2500)
    const client = await page.createCDPSession()
    const { data } = await client.send('Page.captureScreenshot', { format: 'webp', quality: 82 })
    const file = path.join(PREVIEWS, `${city}.webp`)
    fs.writeFileSync(file, Buffer.from(data, 'base64'))
    await shot(page, `10_${city}`)
    const info = await page.evaluate(() => {
      const match = window.__game.getMatch()
      return { hasMatch: !!match, mode: match?.state?.mode ?? null, pos: { ...window.__game.player.position } }
    })
    const real = errors.filter((l) => !ignore(l))
    check(`city_${city}`, info.hasMatch && info.mode === 'tdm' && fs.statSync(file).size > 8000 && real.length === 0,
      { bytes: fs.statSync(file).size, mode: info.mode, errors: real.slice(0, 4) })
  } catch (error) {
    check(`city_${city}`, false, { error: String(error) })
  } finally {
    await page.close()
  }
}

// ── 3. Defend mode on Damascus ──────────────────────────────────────────────
// Its state carries the wave banner in `notice` (title 'Wave 1' on the countdown)
// and the wave count as `roundsToWin`.
try {
  const { page, errors } = await openPage(`${BASE}index.html?map=damascus&defend=4&waves=2&weather=day`, { width: 1280, height: 576 })
  try {
    await waitGame(page)
    await sleep(1500)
    const state = await page.evaluate(() => {
      const match = window.__game.getMatch()
      const s = match?.state
      return s ? {
        phase: s.phase, round: s.round, waves: s.roundsToWin, cleared: s.playerRoundWins,
        botsAlive: s.botsAlive, botsTotal: s.botsTotal,
        noticeTitle: s.notice?.title ?? '', noticeDetail: s.notice?.detail ?? '',
      } : null
    })
    check('defend_active', (state?.noticeTitle === 'Wave 1' || state?.noticeTitle === 'Hold the point')
      && state.waves === 2 && state.botsTotal >= 1 && /^(countdown|active)$/.test(state.phase ?? ''), state ?? {})
    await shot(page, '11_defend_damascus')
    const real = errors.filter((l) => !ignore(l))
    check('defend_no_errors', real.length === 0, { errors: real.slice(0, 5) })
  } finally {
    await page.close()
  }
} catch (error) {
  check('defend_active', false, { error: String(error) })
}

// ── 4. A local outfit (keffiyeh) is put on the soldier ──────────────────────
try {
  const { page } = await openPage(`${BASE}index.html?map=beirut&tdm=4&weather=day`, { width: 1024, height: 576, skin: 'keffiyeh' })
  try {
    await waitGame(page)
    const cloth = await page.evaluate(() => {
      let found = false
      window.__game.character.object.traverse((node) => { if (node.name === 'skin-head-cloth') found = true })
      return found
    })
    check('skin_keffiyeh', cloth, { cloth })
    await shot(page, '12_keffiyeh')
  } finally {
    await page.close()
  }
} catch (error) {
  check('skin_keffiyeh', false, { error: String(error) })
}

await browser.close()
fs.writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n')
console.log(report.ok ? 'SMOKE-AR: ALL PASS' : 'SMOKE-AR: FAILURES')
process.exit(report.ok ? 0 : 1)
