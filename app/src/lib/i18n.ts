/**
 * English / Tamil. Text is written in English in the code and looked up here,
 * so anything not yet translated simply stays in English.
 *
 * The chosen language is kept on the device. Changing it re-mounts the app
 * (see the root layout), so plain `tr()` calls pick up the new language
 * without every screen subscribing to it.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'

export type Lang = 'en' | 'ta'
const KEY = 'farm.lang'
let current: Lang = 'en'

export const getLang = () => current

export async function loadLang(): Promise<Lang> {
  try {
    const v = await AsyncStorage.getItem(KEY)
    current = v === 'ta' ? 'ta' : 'en'
  } catch {}
  return current
}

const listeners = new Set<(l: Lang) => void>()

/** The root layout listens so it can re-mount the app in the new language. */
export function onLangChange(cb: (l: Lang) => void) {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}

export async function saveLang(lang: Lang) {
  current = lang
  try { await AsyncStorage.setItem(KEY, lang) } catch {}
  listeners.forEach((cb) => cb(lang))
}

/** Translate a fixed English string; `{x}` placeholders are filled from `vars`. */
export function tr(en: string, vars?: Record<string, string | number>, lang: Lang = current): string {
  let s = lang === 'ta' ? (TA[en] ?? en) : en
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v))
  return s
}

const TA: Record<string, string> = {
  // Navigation
  'Overview': 'கண்ணோட்டம்',
  'Animals': 'கால்நடைகள்',
  'Money': 'பணம்',
  'Stock': 'இருப்பு',
  'Cameras': 'கேமராக்கள்',
  'Settings': 'அமைப்புகள்',
  'Health check': 'உடல்நல சோதனை',
  'Vaccinations': 'தடுப்பூசிகள்',
  'Add record': 'பதிவு சேர்',

  // Species
  'Goat': 'ஆடு', 'Goats': 'ஆடுகள்',
  'Cow': 'மாடு', 'Cows': 'மாடுகள்',
  'Chicken': 'கோழி', 'Chickens': 'கோழிகள்',

  // Status and sex
  'Healthy': 'நலமாக உள்ளது', 'Sick': 'நோய்வாய்ப்பட்டது', 'Pregnant': 'சினையாக உள்ளது', 'Sold': 'விற்கப்பட்டது', 'Dead': 'இறந்தது',
  'Female': 'பெண்', 'Male': 'ஆண்', 'Mixed': 'கலப்பு',

  // Animal fields
  'Species': 'இனம்',
  'Name': 'பெயர்',
  'Tag / ID': 'காது வில்லை / எண்',
  'Tag': 'வில்லை',
  'Head count': 'எண்ணிக்கை',
  'Head': 'எண்ணிக்கை',
  'Breed': 'வகை',
  'Sex': 'பாலினம்',
  'Birth / arrival date': 'பிறந்த / வந்த தேதி',
  'Weight (kg)': 'எடை (கிலோ)',
  'Weight': 'எடை',
  'Age': 'வயது',
  'Status': 'நிலை',
  'Notes': 'குறிப்புகள்',
  'Use 1 for a single animal, more for a flock or herd': 'ஒரு விலங்குக்கு 1, மந்தைக்கு மொத்த எண்ணிக்கை',

  // Health and vaccinations
  'Animal': 'விலங்கு',
  'Date': 'தேதி',
  'Type': 'வகை',
  'Check-up': 'பரிசோதனை', 'Treatment': 'சிகிச்சை', 'Deworming': 'குடற்புழு நீக்கம்', 'Vet visit': 'கால்நடை மருத்துவர் வருகை',
  'Weighing': 'எடை அளவீடு',
  'What happened': 'என்ன நடந்தது',
  'Cost': 'செலவு',
  'Vaccine': 'தடுப்பூசி',
  'Or whole species': 'அல்லது முழு இனத்துக்கும்',
  'Due date': 'செலுத்த வேண்டிய தேதி',
  'Given on': 'செலுத்திய தேதி',
  'Health log': 'உடல்நல பதிவேடு',
  'Mark given': 'செலுத்தியதாகக் குறி',
  'Schedule': 'திட்டமிடு',
  'Add note': 'குறிப்பு சேர்',
  'None scheduled.': 'எதுவும் திட்டமிடப்படவில்லை.',
  'AI health check': 'AI உடல்நல சோதனை',
  'Note': 'குறிப்பு',

  // Common actions
  'Edit': 'திருத்து',
  'Save changes': 'மாற்றங்களைச் சேமி',
  'Today': 'இன்று',
  'Yesterday': 'நேற்று',
  'None': 'ஏதுமில்லை',
  'Undo': 'செயல்தவிர்',
  'All': 'அனைத்தும்',
  'Unnamed': 'பெயரில்லை',
  'Add animal': 'விலங்கைச் சேர்',
  'Delete animal': 'விலங்கை நீக்கு',
  'Add health entry': 'உடல்நல பதிவு சேர்',
  'Add vaccination': 'தடுப்பூசி சேர்',
  'Please fill in: {fields}': 'இவற்றை நிரப்பவும்: {fields}',
  'Nothing added yet': 'இன்னும் எதுவும் சேர்க்கவில்லை',
  'No animals yet': 'இன்னும் கால்நடைகள் இல்லை',
  'No match': 'பொருத்தம் இல்லை',
  'Add each goat or cow, or a whole flock of chickens with a head count.': 'ஒவ்வொரு ஆடு, மாட்டையும் அல்லது கோழி மந்தையை எண்ணிக்கையுடன் சேர்க்கவும்.',
  'Hide sold and dead': 'விற்றவை, இறந்தவற்றை மறை',
  'Show sold and dead': 'விற்றவை, இறந்தவற்றைக் காட்டு',
  '{name} marked {status}': '{name}: {status} எனக் குறிக்கப்பட்டது',
  '{name} marked as given': '{name} செலுத்தியதாகக் குறிக்கப்பட்டது',
  'Check {name} from a photo': '{name}-ஐப் புகைப்படம் மூலம் சோதிக்கவும்',
  'The result is saved to the health log.': 'முடிவு உடல்நல பதிவேட்டில் சேமிக்கப்படும்.',

  // Overview
  'Livestock': 'கால்நடைகள்',
  'All healthy': 'அனைத்தும் நலம்',
  'Net this month': 'இந்த மாத நிகர லாபம்',
  'Balance': 'இருப்புத் தொகை',
  'Feed left': 'மீதமுள்ள தீவனம்',
  'Needs attention': 'கவனிக்க வேண்டியவை',
  'Nothing to do today': 'இன்று செய்ய எதுவும் இல்லை',
  'Feed levels': 'தீவன அளவு',
  'Herd': 'மந்தை',
  'All animals': 'அனைத்து கால்நடைகள்',
  'This month': 'இந்த மாதம்',
  'Income': 'வருமானம்',
  'Spent': 'செலவு',
  'Accounts': 'கணக்குகள்',
  'Overdue': 'தாமதம்',
  'Act soon': 'விரைவில் செய்யவும்',
  'This week': 'இந்த வாரம்',

  // Weighing by tape
  'Weigh with a tape': 'நாடா மூலம் எடை அறிதல்',
  'Measure weight': 'எடை அளவிடு',
  'No scale? A cloth measuring tape is enough.': 'தராசு இல்லையா? துணி அளவு நாடா போதும்.',
  'Heart girth (cm)': 'மார்புச் சுற்றளவு (செ.மீ)',
  'Round the chest, just behind the front legs': 'முன்னங்கால்களுக்குப் பின்னால், மார்பைச் சுற்றி',
  'Body length (cm)': 'உடல் நீளம் (செ.மீ)',
  'From the point of the shoulder to the pin bone': 'தோள் முனையிலிருந்து இடுப்பு எலும்பு வரை',
  'Estimated weight': 'மதிப்பிட்ட எடை',
  'About {kg} kg': 'சுமார் {kg} கிலோ',
  'Usually within about 10% of a scale. Measure the same way each time to see the trend.': 'பொதுவாக தராசு எடையிலிருந்து சுமார் 10% வரை வேறுபடலாம். போக்கைக் காண ஒவ்வொரு முறையும் ஒரே முறையில் அளக்கவும்.',
  'Save weight': 'எடையைச் சேமி',
  'Weight saved: {kg} kg': 'எடை சேமிக்கப்பட்டது: {kg} கிலோ',
  'Enter both measurements in centimetres.': 'இரண்டு அளவுகளையும் செ.மீ-இல் உள்ளிடவும்.',
  'Those measurements look unusual for this animal. Please measure again.': 'இந்த அளவுகள் இந்த விலங்குக்கு வழக்கத்துக்கு மாறாக உள்ளன. மீண்டும் அளக்கவும்.',
  'Weight history': 'எடை வரலாறு',
  'No weights yet.': 'இன்னும் எடைகள் இல்லை.',
  'Tape works for goats and cows, not chickens.': 'நாடா முறை ஆடு, மாடுகளுக்கு மட்டும்; கோழிக்கு அல்ல.',

  // Sale card
  'Sale card': 'விற்பனை அட்டை',
  'For sale': 'விற்பனைக்கு',
  'Asking price': 'கேட்கும் விலை',
  'Seller': 'விற்பவர்',
  'Seller name': 'விற்பவர் பெயர்',
  'Phone': 'தொலைபேசி',
  'Vaccines given': 'செலுத்திய தடுப்பூசிகள்',
  'Last health check': 'கடைசி உடல்நல சோதனை',
  'Weight record': 'எடை பதிவு',
  'Share on WhatsApp': 'வாட்ஸ்அப்பில் பகிர்',
  'Share': 'பகிர்',
  'Card language': 'அட்டை மொழி',
  'Scan for the full record': 'முழு விவரத்துக்கு ஸ்கேன் செய்யவும்',
  'Show this card at the shandy, or share it. Buyers trust a written record.': 'சந்தையில் இந்த அட்டையைக் காட்டவும் அல்லது பகிரவும். எழுதப்பட்ட பதிவை வாங்குபவர் நம்புவார்.',
  'None recorded': 'பதிவு இல்லை',
  'Make a sale card': 'விற்பனை அட்டை உருவாக்கு',
  '{n} months': '{n} மாதங்கள்',
  '{n} years': '{n} ஆண்டுகள்',
  '{kg} kg in {days} days': '{days} நாட்களில் {kg} கிலோ',

  // Settings
  'Language': 'மொழி',
  'Farm server address': 'பண்ணை சர்வர் முகவரி',
  'Farm access key': 'பண்ணை அணுகல் குறியீடு',
  'Save and test connection': 'சேமித்து இணைப்பைச் சோதி',
}
