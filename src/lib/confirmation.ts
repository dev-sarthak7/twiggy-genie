import type { UIMessage } from 'ai';
import { type ToolCall, toolCallsIn } from './tool-outcome';

function offeredBy({ name, outcome }: ToolCall): unknown {
  if (name === 'preview_order' && outcome.status === 'ok') return outcome.data.confirmation_id;
  // A step-up refusal carries the id for the second confirmation.
  if (
    name === 'place_order' &&
    outcome.status === 'failed' &&
    outcome.code === 'RECONFIRMATION_REQUIRED'
  ) {
    return outcome.details.confirmation_id;
  }
  return null;
}

/** The consent gate stopped this call before it ran, so the preview shown before it still stands. */
const wasStoppedByGate = ({ outcome }: ToolCall) =>
  outcome.status === 'failed' && outcome.code === 'USER_CONSENT_REQUIRED';

/**
 * The confirmation id an assistant message ended up asking the user to approve, if any. The
 * consent gate and the confirm button share this rule, so the button shows only when it works.
 */
export function confirmationOffered(message: UIMessage): string | null {
  const latest = toolCallsIn(message)
    .filter(({ name }) => name === 'preview_order' || name === 'place_order')
    .filter((call) => !wasStoppedByGate(call))
    .at(-1);
  const offered = latest && offeredBy(latest);
  return typeof offered === 'string' ? offered : null;
}
