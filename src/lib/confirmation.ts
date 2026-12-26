import type { UIMessage } from 'ai';
import { type ToolCall, toolCallsIn } from './tool-outcome';

export interface Offer {
  confirmationId: string;
  total: number;
  /** A second question, asked because the order is over ₹2,000 or over the user's budget. */
  isStepUp: boolean;
}

function offeredBy({ name, outcome }: ToolCall): Offer | null {
  if (outcome.status === 'running') return null;
  const isPreview = name === 'preview_order' && outcome.status === 'ok';
  // A step-up refusal carries the id for the second confirmation.
  const isStepUp =
    name === 'place_order' &&
    outcome.status === 'failed' &&
    outcome.code === 'RECONFIRMATION_REQUIRED';
  if (!isPreview && !isStepUp) return null;

  const { confirmation_id: confirmationId, total } =
    outcome.status === 'ok' ? outcome.data : outcome.details;
  if (typeof confirmationId !== 'string') return null;
  return { confirmationId, total: Number(total), isStepUp };
}

/** The consent gate stopped this call before it ran, so the preview shown before it still stands. */
const wasStoppedByGate = ({ outcome }: ToolCall) =>
  outcome.status === 'failed' && outcome.code === 'USER_CONSENT_REQUIRED';

/**
 * The order an assistant message ended up asking the user to approve, if any. The consent gate, the
 * confirm button and the spoken total share this rule, so they always agree.
 */
export function offerIn(message: UIMessage): Offer | null {
  const latest = toolCallsIn(message)
    .filter(({ name }) => name === 'preview_order' || name === 'place_order')
    .filter((call) => !wasStoppedByGate(call))
    .at(-1);
  return latest ? offeredBy(latest) : null;
}
