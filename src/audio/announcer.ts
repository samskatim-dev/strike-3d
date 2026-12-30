import { isArabic } from '../i18n'
import { settings } from '../settings'

/**
 * Spoken callouts in the player's language. Uses the voice the device already
 * has; when it has no voice for the language the game stays silent rather than
 * reading the line in the wrong voice.
 */
interface Line {
  ar: string
  en: string
}

const WAVE_WORDS = ['', 'وحدة', 'تنين', 'تلاتة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'تمانة', 'تسعة', 'عشرة']

function voices(): SpeechSynthesisVoice[] {
  try {
    return typeof speechSynthesis === 'undefined' ? [] : speechSynthesis.getVoices()
  } catch {
    return []
  }
}

function say(line: Line) {
  try {
    if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return
    const arabic = isArabic()
    const lang = arabic ? 'ar' : 'en'
    const voice = voices().find((candidate) => candidate.lang.toLowerCase().startsWith(lang))
    if (!voice) return
    const utterance = new SpeechSynthesisUtterance(arabic ? line.ar : line.en)
    utterance.voice = voice
    utterance.lang = voice.lang
    utterance.rate = 1.05
    utterance.volume = Math.max(0, Math.min(1, settings.volume))
    speechSynthesis.cancel()
    speechSynthesis.speak(utterance)
  } catch {
    // No speech on this browser: the game goes on without it.
  }
}

export const announcer = {
  roundStart: () => say({ ar: 'الجولة بلشت', en: 'Round started' }),
  roundWon: () => say({ ar: 'ربحت الجولة', en: 'Round won' }),
  roundLost: () => say({ ar: 'خسرت الجولة', en: 'Round lost' }),
  wave: (n: number) => say({ ar: `الموجة ${WAVE_WORDS[n] ?? n}`, en: `Wave ${n}` }),
  waveCleared: () => say({ ar: 'انكسرت الموجة', en: 'Wave cleared' }),
  siteLost: () => say({ ar: 'سقط الموقع', en: 'The site was lost' }),
  siteHeld: () => say({ ar: 'صمدت بالموقع', en: 'You held the site' }),
}
