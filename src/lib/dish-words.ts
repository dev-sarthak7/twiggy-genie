import { isPlainYes } from './plain-yes';

/**
 * How speech recognisers write Indian dish names, and how the menu spells them. Words that also
 * mean something else ("water", "power", "chat") are only replaced next to a word that settles it.
 */
const HEARD_AS: [heard: string, onMenu: string][] = [
  ['idly|idlis|idlies|idley|iddli|itli|italy|idle', 'idli'],
  ['sambhar|sambaar|sambhaar|samba|sam bar', 'sambar'],
  ['dosha|dossa|dhosa|dosai|doosa', 'dosa'],
  ['(?:my sore|maisur|mysuru)(?= masala)', 'mysore'],
  ['(?:medu|mendu|madhu|may do|made to) (?:vada|wada|vadai|bada|water|vader)', 'medu vada'],
  ['(?:wada|bada|water|vader|vada) (?:pao|paav|pau|pow|power|bhav)', 'vada pav'],
  ['(?:pao|paav|pau|pow|power|bhav) (?:bhaji|bhajji|baji|budgie)', 'pav bhaji'],
  ['wada|vadai', 'vada'],
  ['upama|uppma|oopma|up ma', 'upma'],
  ['rawa', 'rava'],
  ['(?:bhel|bel|bell|bail|bale) ?(?:poori|puree|pury|puri)', 'bhel puri'],
  ['(?:pani|paani|funny) ?(?:poori|puree|pury|puri)', 'pani puri'],
  ['dabelli|dabelly|dubeli|daabeli', 'dabeli'],
  ['(?<=(?:sprouts?|papdi|aloo) )(?:chat|chart)', 'chaat'],
  ['kichdi|kichadi|khichadi|khichri|kichri', 'khichdi'],
  [
    '(?:chole|chhole|choley|cholay|chola|chhola) (?:bhatura|bhature|batura|bature)',
    'chole bhature',
  ],
  ['chhole|choley|cholay', 'chole'],
  ['biriyani|briyani|biriani|biryan|buryani|birani', 'biryani'],
  ['panir|panneer|paner|pannier', 'paneer'],
  ['chil(?:i|ly)(?= (?:paneer|chicken))', 'chilli'],
  ['kadhai|karahi|kadhaai|karhai', 'kadai'],
  ['(?:dal|daal|dhal|doll|dull) (?:makhani|makhni|makani)', 'dal makhani'],
  ['alu|aalu|allu', 'aloo'],
  ['parantha|paranthas|parata', 'paratha'],
  ['(?:zeera|jira)(?= rice)', 'jeera'],
  ['rogan (?:jos|joss|ghosh)|roganjosh', 'rogan josh'],
  ['(?:kati|katti|kaathi|kathy|katie)(?= rolls?)', 'kathi'],
  ['kung (?:pow|pau|fu|paw)', 'kung pao'],
  ['(?:haka|hacker|hukka)(?= noodles?)', 'hakka'],
  ['szechuan|szechwan|sichuan|shezwan|schezuan', 'schezwan'],
  ['chettinadu|chetinad|chettinaad', 'chettinad'],
  ['ras malai|rasmalayi|russ malai', 'rasmalai'],
  ['gulab (?:jaman|jamoon|jamin|jammun)', 'gulab jamun'],
  ['(?<=peanut )(?:chiki|chicky|cheeky)', 'chikki'],
];

const CORRECTIONS = HEARD_AS.map(([heard, onMenu]) => ({
  pattern: new RegExp(`\\b(?:${heard})\\b`, 'gi'),
  onMenu,
}));

/** Rewrites misheard dish names the way the menu spells them, and leaves all other words alone. */
export const withMenuSpelling = (text: string): string =>
  CORRECTIONS.reduce((result, { pattern, onMenu }) => result.replace(pattern, onMenu), text);

const DISH_WORD =
  /\b(?:idli|sambar|dosa|mysore|medu|vada|pav|bhaji|upma|rava|bhel|pani|puri|dabeli|chaat|khichdi|chole|bhature|biryani|paneer|kadai|dal|makhani|aloo|paratha|jeera|rogan|josh|kathi|kung|pao|hakka|schezwan|manchurian|chettinad|rasmalai|gulab|jamun|chikki|thali|tikka|masala)\b/g;

const countDishWords = (text: string) => text.toLowerCase().match(DISH_WORD)?.length ?? 0;

/**
 * Picks from the recogniser's guesses, best first, the one that names the most dishes. A later
 * guess is never used if it reads as a yes, so guessing about food can not approve an order.
 */
export function bestGuess(guesses: string[]): string {
  const [first = '', ...others] = guesses.map(withMenuSpelling);
  return others
    .filter((guess) => !isPlainYes(guess))
    .reduce((best, guess) => (countDishWords(guess) > countDishWords(best) ? guess : best), first);
}
