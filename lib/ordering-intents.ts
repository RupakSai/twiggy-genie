import { z } from 'zod';
import { cityCenters } from './location';

const numberWords: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, che: 6, saat: 7, aath: 8, nau: 9, das: 10,
};
const words = Object.keys(numberWords).join('|');
const count = (value: string) => numberWords[value.toLowerCase()] ?? Number(value);
export const isHinglish = (text: string) => /[\u0900-\u097f]|\b(bhai|kuch|dikhao|mujhe|chahiye|zyada|nahi|jaldi|mera|mere|abhi|kaunse|mein|logon|liye|kam|kahan|wala|waala|hata|karo|kar do|toh|isme|kitne)\b/i.test(text);

export function orderingLanguage(message: string) {
  if (!isHinglish(message)) return message;
  const value = message.toLowerCase().replace(/मेरा ऑर्डर कहाँ है/g, 'where is my order')
    .replace(/ऑर्डर रद्द करो/g, 'cancel my order').replace(/ऑर्डर की पुष्टि करें/g, 'confirm my order')
    .replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 0x0966))
    .replace(/कार्ट में क्या है/g, 'show my cart').replace(/पिछले ऑर्डर/g, 'previous orders')
    .replace(/दोसा|डोसा/g, 'dosa').replace(/(?:दो|२)\s*(?=dosa)/g, 'do ')
    .replace(/(?:डालो|जोड़ो|ऐड करो)/g, 'add karo')
    .replace(/शाकाहारी/g, 'vegetarian').replace(/मूंगफली/g, 'peanut').replace(/[^\S\n]+/g, ' ');
  if (/\bcart (?:mein|me) kya hai\b/.test(value)) return 'Show my cart';
  if (/\b(?:restaurants?|menu)\s+(?:abhi )?open\b/.test(value) && /\b(?:abhi|kaunse)\b/.test(value)) return 'Which restaurants are open right now?';
  if (/^mera order (?:kahan|kidhar) hai[?.! ]*$/.test(value)) return 'Where is my order?';
  if (/^(?:mera )?order cancel (?:kar do|karo)[.! ]*$/.test(value)) return 'Cancel my order';
  if (/^(?:haan[, ]+)?(?:mera )?order confirm (?:kar do|karo)[.! ]*$/.test(value)) return 'Confirm my order';
  if (/^(?:ek|1) aur add (?:kar do|karo)[.! ]*$/.test(value)) return 'Add one more';
  if (/^cart se (?:ek|1) (?:hata|nikal) do[.! ]*$/.test(value)) return 'Remove one';
  if (/^(?:mera )?(?:last|pichla) (?:wala )?order (?:repeat|reorder) (?:kar do|karo)[.! ]*$/.test(value)) return 'Reorder my previous order';
  return value
    .replace(new RegExp('(' + words + '|\\d+)\\s+(?:logon|log) ke liye', 'gi'), (_, n) => 'for ' + count(n) + ' people')
    .replace(/\b(\d[\d,]*)\s+(?:ka )?budget\b/g, 'budget $1')
    .replace(/\b(?:kam spicy|mirch kam)\b/g, 'mild')
    .replace(/\bchahiye\b/g, 'want')
    .replace(/\bkuch (?:khana|food)\b/g, 'something')
    .replace(/\b(?:zyada|bahut) spicy (?:nahi|nahin)\b/g, 'mild')
    .replace(/\b(?:bina|bagair)\s+(?=peanuts?|dairy|soy|gluten|egg|milk)/g, 'without ')
    .replace(/\b(peanuts?|dairy|soy|gluten|egg|milk) (?:toh )?(?:nahi|nahin)\b/g, 'no $1')
    .replace(/\b(\d+)\s*(?:rupaye|rupees|rs)?\s*(?:se kam|ke andar)\b/g, 'under $1')
    .replace(/\b(\d+)\s*(?:minute|min) mein\b/g, 'within $1 minutes')
    .replace(/\b(?:dikhao|batao|dikhana)\b/g, 'find')
    .replace(/\bjaldi delivery\b/g, 'fast delivery')
    .replace(new RegExp('^(' + words + '|\\d+)\\s+(.{1,90}?) add (?:kar do|karo)[.! ]*$', 'i'),
      (_, n, dish) => `Add ${count(n)} ${dish}`)
    .replace(/\b(?:pichla|last wala) order\b/g, 'previous order');
}

const group = /\b(?:group(?: meal| order)?|for (?:[3-9]|1\d|20|three|four|five|six|seven|eight|nine|ten) (?:people|persons|of us)|we are .{0,24}?(?:people|friends|family))\b/i;
export function groupRequest(message: string) {
  if (!group.test(message)) return null;
  const size = message.match(new RegExp('(?:we are|for|group of)\\s+(' + words + '|\\d+)(?:\\s+(?:people|friends|persons|of us))?', 'i'));
  const diners = [...message.matchAll(new RegExp('\\b(' + words + '|\\d+)\\s+(?:are |is |eats? |want |needs? )?(jain|vegetarian|veg|chicken|non[- ]?veg(?:etarian)?|eggetarian)\\b', 'gi'))]
    .map(([, n, option]) => ({ quantity: count(n), diet: /jain/i.test(option) ? 'jain' as const : /egg/i.test(option) ? 'egg' as const
      : /chicken|non/i.test(option) ? 'nonveg' as const : 'veg' as const, chicken: /chicken/i.test(option) }));
  const perPerson = message.match(/(?:₹|rs\.?\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*(?:rupees?\s*)?(?:per (?:person|head)|each)\b/i);
  return { size: size ? count(size[1]) : undefined, diners,
    perPerson: perPerson ? Number(perPerson[1].replaceAll(',', '')) : undefined };
}

export const weatherRequest = /\b(?:weather|rain(?:ing|y)?|hot (?:day|afternoon|outside)|cold (?:day|evening|outside)|warm (?:food|dinner|meal)|refreshing)\b/i;
const observation = z.object({ current: z.object({ temperature_2m: z.number().finite(), weather_code: z.number().int().min(0).max(99) }) });
export function weatherMood(temperature: number, code: number) {
  if (code >= 51 && code !== 77) return 'rain';
  if (temperature >= 30) return 'heat';
  if (temperature <= 17 || code === 77) return 'cold';
  return 'mild';
}
export async function currentWeather(city: keyof typeof cityCenters) {
  if (process.env.TWIGGY_WEATHER !== 'open-meteo') return null;
  const centre = cityCenters[city];
  try {
    const params = new URLSearchParams({ latitude: String(centre.lat.toFixed(2)), longitude: String(centre.lng.toFixed(2)),
      current: 'temperature_2m,weather_code' });
    const resp = await fetch('https://api.open-meteo.com/v1/forecast?' + params, { signal: AbortSignal.timeout(3000),
      next: { revalidate: 900 }, redirect: 'error' });
    if (!resp.ok) return null;
    const { current } = observation.parse(await resp.json());
    return { mood: weatherMood(current.temperature_2m, current.weather_code), temperature: Math.round(current.temperature_2m) };
  } catch { return null; }
}
