const word = (alternatives: string) =>
  new RegExp(`(?<![\\p{L}\\p{M}])(?:${alternatives})(?![\\p{L}\\p{M}])`, 'iu');

const YES = word(
  [
    'yes|yep|yeah|yup|sure|ok|okay|confirm|confirmed|proceed|perfect',
    'go ahead|do it|order it|place it|place the order|(?:looks|sounds) good',
    'haan?|haanji|ji|theek hai|thik hai|chalo|(?:order|place|book) kar ?do',
    // Hindi dictation writes English words in Devanagari too.
    'हाँ|हां|जी|ठीक है|यस|ओके|कन्फर्म|ऑर्डर कर (?:दो|दीजिए)',
  ].join('|'),
);

/** Words that turn a yes into a refusal, a condition or a change to the order. */
const QUALIFIER = word(
  [
    "no|nope|not|never|don'?t|wait|stop|hold on|but|cancel",
    'instead|change|remove|swap|without|make it|add|also|extra|more',
    '(?<!go ahead )and|two|three|four|five|six|half|double|teen|chaar|paanch',
    'nahi|nahin|mat|ruko|lekin|aur|bhi|नहीं|मत|रुको|लेकिन|और|भी|नो|कैंसल|रहने दो',
    // "दो" is both "two" and the end of "ऑर्डर कर दो".
    '(?<!कर )दो|तीन|चार|पाँच|पांच',
  ].join('|'),
);

/**
 * Whether a message is a plain yes. Fails closed: "yes, but add a naan", "yes, two of them" and "is it
 * ok?" are not consent. Wrongly rejecting a yes costs one extra question, not an unwanted order.
 */
export function isPlainYes(text: string): boolean {
  const message = text.replaceAll('’', "'");
  return YES.test(message) && !QUALIFIER.test(message) && !/[?\d]/.test(message);
}
