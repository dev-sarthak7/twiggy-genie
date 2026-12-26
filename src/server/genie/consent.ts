import type { UIMessage } from 'ai';
import { offerIn } from '@/lib/confirmation';
import { isPlainYes } from '@/lib/plain-yes';

/**
 * The one confirmation id Genie may use this turn, or null. Decided before the model runs, from
 * the stored conversation: the user must say yes directly after the message that showed the order.
 */
export function findApprovedConfirmation(history: UIMessage[], userText: string): string | null {
  const previous = history.at(-1);
  if (previous?.role !== 'assistant' || !isPlainYes(userText)) return null;
  return offerIn(previous)?.confirmationId ?? null;
}
