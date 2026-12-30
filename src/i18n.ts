/**
 * STRIKE 3D — Arabic and English for the game's menus, HUD and touch controls.
 *
 * The game was written in English. Arabic players get the same screens in
 * Arabic: English source strings are looked up in `AR` (exact) or `AR_PATTERNS`
 * (text with numbers in it) when the language is Arabic. Anything not listed
 * stays in English, so a missing line never breaks a screen.
 */

import { AR, AR_PATTERNS } from './i18n-ar'

export type Lang = 'ar' | 'en'

export const BRAND = 'STRIKE 3D'

const STORAGE_KEY = 'strike3d:lang'
const AR_FONT = '"Noto Kufi Arabic", "Noto Sans Arabic", "Segoe UI", Tahoma, "Geeza Pro", "Arial", sans-serif'

function urlLang(): Lang | null {
  const value = new URLSearchParams(location.search).get('lang')
  return value === 'ar' || value === 'en' ? value : null
}

function stored(): Lang | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value === 'ar' || value === 'en' ? value : null
  } catch {
    return null
  }
}

function initial(): Lang {
  const fromUrl = urlLang()
  if (fromUrl) {
    try { localStorage.setItem(STORAGE_KEY, fromUrl) } catch { /* private window */ }
    return fromUrl
  }
  const saved = stored()
  if (saved) return saved
  const browser = (navigator.languages?.[0] ?? navigator.language ?? '').toLowerCase()
  return browser.startsWith('ar') ? 'ar' : 'en'
}

let lang: Lang = initial()

export const getLang = (): Lang => lang
export const isArabic = (): boolean => lang === 'ar'
/** Arabic needs its own font for the lettering drawn on the HUD and the map. */
export const letterFont = (latin: string): string => (isArabic() ? AR_FONT : latin)

export function setLang(next: Lang) {
  if (next === lang) return
  lang = next
  try { localStorage.setItem(STORAGE_KEY, next) } catch { /* private window */ }
  location.reload()
}

/** Translate one string into Arabic when the game is in Arabic. Anything else comes back as it is. */
export function tr(text: string): string {
  if (lang !== 'ar' || !text) return text
  const parts = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)
  if (!parts) return text
  const [, lead, core, tail] = parts
  const exact = AR[core]
  if (exact !== undefined) return lead + exact + tail
  for (const [pattern, replace] of AR_PATTERNS) {
    if (pattern.test(core)) return lead + core.replace(pattern, replace) + tail
  }
  return text
}

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'CANVAS', 'CODE'])
const ATTRIBUTES = ['placeholder', 'aria-label', 'title']

function translateText(node: Node) {
  const value = node.nodeValue ?? ''
  const next = tr(value)
  if (next !== value) node.nodeValue = next
}

function translateAttributes(element: Element) {
  for (const name of ATTRIBUTES) {
    const value = element.getAttribute(name)
    if (!value) continue
    const next = tr(value)
    if (next !== value) element.setAttribute(name, next)
  }
}

function translateTree(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    translateText(root)
    return
  }
  if (!(root instanceof Element) || SKIP.has(root.tagName)) return
  translateAttributes(root)
  for (const child of root.childNodes) translateTree(child)
}

/** Text the game draws on its canvases (HUD, minimap, touch labels) in Arabic. */
function hookCanvasText() {
  const proto = CanvasRenderingContext2D.prototype
  const fill = proto.fillText
  const stroke = proto.strokeText
  proto.fillText = function (text: string, x: number, y: number, maxWidth?: number) {
    if (maxWidth === undefined) fill.call(this, tr(text), x, y)
    else fill.call(this, tr(text), x, y, maxWidth)
  }
  proto.strokeText = function (text: string, x: number, y: number, maxWidth?: number) {
    if (maxWidth === undefined) stroke.call(this, tr(text), x, y)
    else stroke.call(this, tr(text), x, y, maxWidth)
  }
}

/**
 * Turn the page into Arabic when that is the language the player reads, and
 * keep translating whatever the game adds afterwards (menus, settings, HUD
 * labels in the page, buttons).
 */
export function initI18n() {
  hookCanvasText()
  document.documentElement.lang = lang
  document.documentElement.classList.toggle('lang-ar', lang === 'ar')
  document.body.classList.toggle('lang-ar', lang === 'ar')
  if (lang !== 'ar') return
  translateTree(document.body)
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'characterData') translateText(record.target)
      else if (record.type === 'attributes' && record.target instanceof Element) translateAttributes(record.target)
      else for (const added of record.addedNodes) translateTree(added)
    }
  })
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRIBUTES,
  })
}
