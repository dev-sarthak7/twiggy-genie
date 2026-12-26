import type { UIMessage } from 'ai';
import { confirmationOffered } from '@/lib/confirmation';
import { formatRupees } from '@/lib/format';
import { type ToolCall, textOf, toolCallsIn, toToolCall } from '@/lib/tool-outcome';
import type { OrderOutput, PreviewOutput } from '@/server/contracts';
import { Bill } from './bill';
import { OrderTracker } from './order-tracker';
import { ToolTrace } from './tool-trace';

const ORDER_TOOLS = ['place_order', 'track_order', 'cancel_order'];

interface ChatMessageProps {
  message: UIMessage;
  /** Set only on the newest reply, once it is complete. */
  onConfirm?: () => void;
  /** The newest order card in the conversation: the only one that updates itself. */
  liveCallId?: string;
}

export function ChatMessage({ message, onConfirm, liveCallId }: ChatMessageProps) {
  if (message.role === 'user') {
    return (
      <p className="ml-auto w-fit max-w-[85%] rounded-xl rounded-br-sm bg-leaf-tint px-4 py-2.5 whitespace-pre-wrap">
        {textOf(message)}
      </p>
    );
  }
  const offered = onConfirm ? confirmationOffered(message) : null;
  return (
    <div className="space-y-3">
      {message.parts.map((part, index) => {
        const key = `${message.id}-${index}`;
        if (part.type === 'text') return <Reply key={key} text={part.text} />;
        const call = toToolCall(part);
        if (!call) return null;
        return (
          <div key={key} className="space-y-3">
            <ToolTrace call={call} />
            <ToolCard call={call} live={call.id === liveCallId} />
          </div>
        );
      })}
      {offered && (
        <button type="button" className="button" onClick={onConfirm}>
          {confirmLabel(message, offered)}
        </button>
      )}
    </div>
  );
}

function confirmLabel(message: UIMessage, confirmationId: string): string {
  for (const { outcome } of toolCallsIn(message)) {
    if (outcome.status === 'running') continue;
    const payload = outcome.status === 'ok' ? outcome.data : outcome.details;
    if (payload.confirmation_id !== confirmationId) continue;
    const total = formatRupees(Number(payload.total));
    return outcome.status === 'ok' ? `Place order for ${total}` : `Yes, spend ${total}`;
  }
  return 'Place order';
}

function ToolCard({ call, live }: { call: ToolCall; live: boolean }) {
  const { name, outcome } = call;
  if (outcome.status !== 'ok') return null;
  // The MCP server validates tool output against these same schemas before sending it.
  if (name === 'preview_order') {
    return (
      <div className="max-w-md drop-shadow-[0_1px_3px_rgb(15_61_42/0.35)]">
        <Bill order={outcome.data as PreviewOutput} />
      </div>
    );
  }
  if (ORDER_TOOLS.includes(name)) {
    return <OrderTracker initial={outcome.data as OrderOutput} live={live} />;
  }
  return null;
}

/** Replies are plain text. Models sometimes add bold markers anyway, so those are dropped. */
function Reply({ text }: { text: string }) {
  if (!text.trim()) return null;
  return <p className="max-w-prose whitespace-pre-wrap">{text.replaceAll('**', '')}</p>;
}

/** The call behind the newest order card, so that only one card follows live updates. */
export function findLiveCallId(messages: UIMessage[]): string | undefined {
  return messages
    .flatMap(toolCallsIn)
    .filter(({ name, outcome }) => ORDER_TOOLS.includes(name) && outcome.status === 'ok')
    .at(-1)?.id;
}
