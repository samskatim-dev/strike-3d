/**
 * STRIKE 3D — more Arabic: the six city maps, the defend mode, local outfits,
 * local bot names and the new HUD lines. Kept apart from `i18n-ar.ts` so the
 * extra strings are easy to find; they are merged into the dictionary once,
 * when this module is first loaded.
 */
import { AR, AR_PATTERNS } from './i18n-ar'

const MORE: Record<string, string> = {
  // Modes
  'Defend': 'دافع',
  'Hold the point while waves of bots try to take it.': 'احمي النقطة بينما موجات البوتات تحاول تحتلّها.',
  'Waves': 'الموجات',
  'Hold the point': 'احمي النقطة',

  // Cities
  'Damascus': 'دمشق',
  'Old stone houses, arcades, a souk and a fountain in the courtyard.': 'بيوت حجرية عتيقة وقناطر وسوق ونافورة بوسط الحوش.',
  'Amman': 'عمّان',
  'A hillside quarter of stone houses, metal stairs and olive trees.': 'حي عالجبلة ببيوت حجرية ودرج معدني وشجر زيتون.',
  'Cairo': 'القاهرة',
  'An old street with tall houses, market stalls and two minarets.': 'شارع قديم بعمارات عالية ودكاكين ومئذنتين.',
  'Riyadh': 'الرياض',
  'A Najdi quarter of mud houses, a majlis tent and palm trees.': 'حي نجدي ببيوت طين وبيت شعر ونخيل.',
  'Casablanca': 'الدار البيضاء',
  'White arcades and a round blue souq of containers.': 'أروقة بيضا وسوق دائري أزرق من الحاويات.',

  // Weapons
  'AK-47': 'كلاشنكوف',
  'VX-9': 'في إكس-٩',

  // Outfits
  'Skin': 'الزي',
  'Default': 'الافتراضي',
  'Keffiyeh': 'كوفية',
  'Thobe': 'ثوب',
  'Jacket': 'جاكيت',

  // Defend HUD
  'Wave cleared': 'انكسرت الموجة',
  'The site was lost': 'سقط الموقع',
  'You held the site': 'صمدت بالموقع',

  // Bot names
  'Abu Ali': 'أبو علي',
  'Zain': 'زين',
  'Rami': 'رامي',
  'Hamza': 'حمزة',
  'Khaled': 'خالد',
  'Samer': 'سامر',
  'Jad': 'جاد',
  'Karim': 'كريم',
  'Nour': 'نور',
  'Fadi': 'فادي',
  'Marwan': 'مروان',
  'Walid': 'وليد',

  // Home screen
  'The Arab battlefield': 'ساحة المعركة العربية',

  // About screen
  'STRIKE 3D is a free browser shooter built on Ravok by mshaheerz, with an Arabic interface, six Arab city maps (Beirut, Damascus, Amman, Cairo, Riyadh, Casablanca), a defend mode and Arabic outfits. First and third person, bots, vehicles and more.':
    'STRIKE 3D لعبة تصويب مجانية عالمتصفح، مبنية على Ravok من mshaheerz، بواجهة عربية وست خرائط لمدن عربية (بيروت، دمشق، عمّان، القاهرة، الرياض، الدار البيضاء) ووضع «دافع» وأزياء عربية. منظور أول وثالث، بوتات، سيارات وأكثر.',
}

const MORE_PATTERNS: Array<[RegExp, string]> = [
  [/^Wave (\d+)$/, 'الموجة $1'],
  [/^Starts in (\d+)\. Hold the point$/, 'يبدأ خلال $1. اثبت عالنقطة'],
  [/^Capture (\d+)%$/, 'الاحتلال $1%'],
  [/^Waves held (\d+) of (\d+)$/, 'موجات صمدتها: $1 من $2'],
]

Object.assign(AR, MORE)
AR_PATTERNS.push(...MORE_PATTERNS)
