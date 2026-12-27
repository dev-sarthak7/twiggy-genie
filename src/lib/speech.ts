import type { UIMessage } from 'ai';
import { offerIn } from './confirmation';
import { formatRupees } from './format';

export const SPEECH_LANGUAGES = { 'en-IN': 'English', 'hi-IN': 'हिन्दी' } as const;
export type SpeechLanguage = keyof typeof SPEECH_LANGUAGES;

/** Roman-letter Hinglish is read by the Indian English voice, which handles it well enough. */
export const languageOf = (text: string): SpeechLanguage =>
  /\p{Script=Devanagari}/u.test(text) ? 'hi-IN' : 'en-IN';

const RUPEE_WORD: Record<SpeechLanguage, string> = { 'en-IN': 'rupees', 'hi-IN': 'रुपये' };

function toSpokenText(text: string, language: SpeechLanguage): string {
  return text
    .replace(/₹\s?([\d,]*\d)/g, (_, amount: string) => {
      return `${amount.replaceAll(',', '')} ${RUPEE_WORD[language]}`;
    })
    .replaceAll('**', '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s*\n+\s*/g, '\n')
    .trim();
}

/** Splits after each line and sentence. The full stop in a numbered list, "1. Naan", is neither. */
const toSentences = (text: string) => text.split(/\n|(?<=[^\d\s][.?!।])\s+/);

/**
 * What to read aloud for a finished reply, one sentence at a time so there can be pauses between. Someone listening may not see the bill, so when the
 * reply asks for a yes, the server's total is always spoken, even if the model left it out.
 */
export function spokenReply(
  message: UIMessage,
): { sentences: string[]; language: SpeechLanguage } | null {
  const reply = message.parts
    .flatMap((part) => (part.type === 'text' && part.text.trim() ? [part.text.trim()] : []))
    .join('\n');
  const language = languageOf(reply);
  const offer = offerIn(message);
  const total = offer && formatRupees(offer.total);

  const lines = [reply];
  if (total && !reply.includes(total)) {
    lines.push(language === 'hi-IN' ? `बिल का कुल ${total} है।` : `The bill comes to ${total}.`);
  }
  const text = toSpokenText(lines.join('\n'), language);
  return text ? { sentences: toSentences(text), language } : null;
}
