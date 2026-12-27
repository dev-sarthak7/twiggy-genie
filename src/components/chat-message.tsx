import type { UIMessage } from 'ai';
import { type Offer, offerIn } from '@/lib/confirmation';
import { formatRupees } from '@/lib/format';
import { parseReply } from '@/lib/reply-text';
import { type ToolCall, textOf, toolCallsIn, toToolCall } from '@/lib/tool-outcome';
import type { OrderOutput, PreviewOutput } from '@/server/contracts';
import { Bill } from './bill';
import { useGenie } from './genie-provider';
import { OrderTracker } from './order-tracker';
import { ToolTraces } from './tool-trace';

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
  const offer = onConfirm ? offerIn(message) : null;
  return (
    <div className="space-y-3">
      {toBlocks(message).map((block) =>
        block.kind === 'text' ? (
          <Reply key={block.key} text={block.text} />
        ) : (
          <div key={block.key} className="space-y-3">
            <ToolTraces calls={block.calls} />
            {block.calls.map((call) => (
              <ToolCard key={call.id} call={call} live={call.id === liveCallId} />
            ))}
          </div>
        ),
      )}
      {offer && (
        <button type="button" className="button" onClick={onConfirm}>
          {confirmLabel(offer)}
        </button>
      )}
    </div>
  );
}

type MessageBlock = { key: string } & (
  | { kind: 'text'; text: string }
  | { kind: 'calls'; calls: ToolCall[] }
);

/** A reply in reading order, with tool calls that ran back to back gathered into one list. */
function toBlocks(message: UIMessage): MessageBlock[] {
  const blocks: MessageBlock[] = [];
  for (const [index, part] of message.parts.entries()) {
    const key = `${message.id}-${index}`;
    const call = toToolCall(part);
    const previous = blocks.at(-1);
    if (call && previous?.kind === 'calls') previous.calls.push(call);
    else if (call) blocks.push({ key, kind: 'calls', calls: [call] });
    else if (part.type === 'text' && part.text.trim()) {
      blocks.push({ key, kind: 'text', text: part.text });
    }
  }
  return blocks;
}

function confirmLabel({ total, isStepUp }: Offer): string {
  return isStepUp ? `Yes, spend ${formatRupees(total)}` : `Place order for ${formatRupees(total)}`;
}

function ToolCard({ call, live }: { call: ToolCall; live: boolean }) {
  const { customerName } = useGenie();
  const { name, outcome } = call;
  if (outcome.status !== 'ok') return null;
  // The MCP server validates tool output against these same schemas before sending it.
  if (name === 'preview_order') {
    return (
      <div className="max-w-md drop-shadow-[0_1px_3px_rgb(15_61_42/0.35)]">
        <Bill order={outcome.data as PreviewOutput} customerName={customerName} />
      </div>
    );
  }
  if (ORDER_TOOLS.includes(name)) {
    return <OrderTracker initial={outcome.data as OrderOutput} live={live} />;
  }
  return null;
}

function Reply({ text }: { text: string }) {
  return (
    <div className="max-w-prose space-y-3">
      {parseReply(text).map((block, index) =>
        block.kind === 'text' ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: a streaming reply only ever grows at the end.
          <p key={index} className="whitespace-pre-wrap">
            {block.text}
          </p>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: as above.
          <ul key={index} className="list-disc space-y-1.5 pl-5 marker:text-leaf">
            {block.items.map((item, itemIndex) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: as above.
              <li key={itemIndex}>{item}</li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}

/** The call behind the newest order card, so that only one card follows live updates. */
export function findLiveCallId(messages: UIMessage[]): string | undefined {
  return messages
    .flatMap(toolCallsIn)
    .filter(({ name, outcome }) => ORDER_TOOLS.includes(name) && outcome.status === 'ok')
    .at(-1)?.id;
}
