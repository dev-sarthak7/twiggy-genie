import type { UIMessage } from 'ai';
import { confirmationOffered } from '@/lib/confirmation';

const word = (alternatives: string) =>
  new RegExp(`(?<![\\p{L}\\p{M}])(?:${alternatives})(?![\\p{L}\\p{M}])`, 'iu');

const YES = word(
  [
    'yes|yep|yeah|yup|sure|ok|okay|confirm|confirmed|proceed|perfect',
    'go ahead|do it|order it|place it|place the order|(?:looks|sounds) good',
    'haan?|haanji|ji|theek hai|thik hai|chalo|(?:order|place|book) kar ?do',
    'हाँ|हां|जी|ठीक है|ऑर्डर कर दो',
  ].join('|'),
);

/** Words that turn a yes into a refusal, a condition or a change to the order. */
const QUALIFIER = word(
  [
    "no|nope|not|never|don'?t|wait|stop|hold on|but|cancel",
    'instead|change|remove|swap|without|make it|add|also|extra|more',
    'nahi|nahin|mat|ruko|lekin|aur|bhi|नहीं|मत|रुको|लेकिन|और|भी',
  ].join('|'),
);

/**
 * Whether a message is a plain yes. Fails closed: "yes, but add a naan", "yes, 2 of them" and "is it
 * ok?" are not consent. Wrongly rejecting a yes costs one extra question, not an unwanted order.
 */
export function isPlainYes(text: string): boolean {
  const message = text.replaceAll('’', "'");
  return YES.test(message) && !QUALIFIER.test(message) && !/[?\d]/.test(message);
}

/**
 * The one confirmation id Genie may use this turn, or null. Decided before the model runs, from
 * the stored conversation: the user must say yes directly after the message that showed the order.
 */
export function findApprovedConfirmation(history: UIMessage[], userText: string): string | null {
  const previous = history.at(-1);
  if (previous?.role !== 'assistant' || !isPlainYes(userText)) return null;
  return confirmationOffered(previous);
}
