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
  // Counter-Strike mode (bomb defusal)
  'Bomb defusal': 'قصف وتفكيك',
  'Counter-Strike rules: buy guns, plant or defuse the bomb at A or B. 5v5, 30 rounds.': 'قواعد كونتر سترايك: اشترِ سلاحك، ازرع القنبلة أو فكّها عند A أو B. ٥ ضد ٥، ٣٠ جولة.',
  'Dust II': 'داست ٢',
  'Mirage': 'ميراج',
  'Desert bomb-defusal map: Long A, Catwalk, Mid Doors and Tunnels to B.': 'خريطة صحراوية للقصف والتفكيك: لونغ A، الكاتووك، أبواب الميد، والأنفاق إلى B.',
  'Sandstone bomb-defusal map: A Ramp, Connector, Mid and Apartments to B.': 'خريطة حجرية للقصف والتفكيك: منحدر A، الكونكتور، الميد، والشقق إلى B.',
  'BUY [B]': 'شراء [B]',
  // Counter-Strike shop items and lines
  'Glock-18': 'غلوك-١٨',
  'USP-S': 'يو إس بي-إس',
  'Desert Eagle': 'ديزرت إيغل',
  'MP5-SD': 'إم بي ٥',
  'P90': 'بي ٩٠',
  'M4A4': 'إم ٤ إيه ٤',
  'SG 553': 'إس جي ٥٥٣',
  'AUG': 'أوغ',
  'SSG 08': 'إس إس جي ٠٨',
  'AWP': 'أيه دبليو بي',
  'Nova': 'نوفا',
  'M249': 'إم ٢٤٩',
  'HE Grenade': 'قنبلة شديدة الانفجار',
  'Flashbang': 'قنبلة وميض',
  'Smoke Grenade': 'قنبلة دخان',
  'Molotov': 'مولوتوف',
  'Incendiary Grenade': 'قنبلة حارقة',
  'Defuse Kit': 'عدّة تفكيك',
  'Bomb defused': 'فُكّكت القنبلة',
  'You win the match': 'ربحت المباراة',
  'You lost the match': 'خسرت المباراة',
  'Draw': 'تعادل',
  'Terrorists': 'الإرهابيون',
  'Counter-Terrorists': 'القوات المضادة',
  'Terrorist': 'إرهابي',
  'Counter-Terrorist': 'قوات مضادة',
  'Freeze time / buy window. Click an item to buy it. B closes the shop.': 'وقت الشراء. اضغط على السلاح لتشتريه. B يسكّر المتجر.',
  'The buy time is over for this round.': 'انتهى وقت الشراء لهذه الجولة.',
  'grenade': 'قنبلة',
  'defuse kit': 'عدّة تفكيك',
  'Flash time': 'وقت الوميض',
  'Back to the menu': 'رجوع للقائمة',
}

const MORE_PATTERNS: Array<[RegExp, string]> = [
  [/^Wave (\d+)$/, 'الموجة $1'],
  [/^Starts in (\d+)\. Hold the point$/, 'يبدأ خلال $1. اثبت عالنقطة'],
  [/^Capture (\d+)%$/, 'الاحتلال $1%'],
  [/^Waves held (\d+) of (\d+)$/, 'موجات صمدتها: $1 من $2'],
  [/^Round (\d+) — Buy time$/, 'الجولة $1 — وقت الشراء'],
  [/^Bomb planted at ([AB])$/, 'القنبلة مزروعة عند $1'],
  [/^Buy — \$(\d+)$/, 'شراء — $$1'],
  [/^Terrorists win the round — eliminated$/, 'الإرهابيون يفوزون بالجولة — إقصاء'],
  [/^Terrorists win the round — bomb exploded$/, 'الإرهابيون يفوزون بالجولة — انفجار القنبلة'],
  [/^Terrorists win the round — bomb defused$/, 'الإرهابيون يفوزون بالجولة — تفكيك القنبلة'],
  [/^Terrorists win the round — time ran out$/, 'الإرهابيون يفوزون بالجولة — انتهى الوقت'],
  [/^Counter-Terrorists win the round — eliminated$/, 'القوات المضادة تفوز بالجولة — إقصاء'],
  [/^Counter-Terrorists win the round — bomb exploded$/, 'القوات المضادة تفوز بالجولة — انفجار القنبلة'],
  [/^Counter-Terrorists win the round — bomb defused$/, 'القوات المضادة تفوز بالجولة — تفكيك القنبلة'],
  [/^Counter-Terrorists win the round — time ran out$/, 'القوات المضادة تفوز بالجولة — انتهى الوقت'],
  [/^Terrorists \(you\) · shop open (\d+)s$/, 'الإرهابيون (أنت) · المتجر مفتوح $1 ث'],
  [/^Counter-Terrorists \(you\) · shop open (\d+)s$/, 'القوات المضادة (أنت) · المتجر مفتوح $1 ث'],
  [/^Hold E to plant at ([AB])$/, 'اضغط E لتزرع عند $1'],
  [/^Planting at ([AB])…$/, 'عم تزرع عند $1…'],
  [/^Hold E to defuse \((\d+) s\)$/, 'اضغط E لتفكّك ($1 ث)'],
  [/^Defusing…$/, 'عم تفكّك…'],
  [/^(\d+) s to defuse or explode$/, '$1 ث للتفكيك أو الانفجار'],
  [/^R(\d+)\/(\d+)$/, 'ج$1/$2'],
  [/^BOMB ([AB]) (\S+)$/, 'قنبلة $1 $2'],
]

Object.assign(AR, MORE)
AR_PATTERNS.push(...MORE_PATTERNS)
