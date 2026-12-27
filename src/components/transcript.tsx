import type { UIMessage } from 'ai';
import { useEffect, useRef } from 'react';
import { toolCallsIn } from '@/lib/tool-outcome';
import { ChatMessage, findLiveCallId } from './chat-message';
import { useGenie } from './genie-provider';

const STARTERS = [
  { text: 'Something spicy under ₹300', hint: 'By taste and price' },
  { text: 'Kuch halka khana hai, jaldi', hint: 'In Hinglish, light and quick' },
  { text: 'Find me a good biryani', hint: 'By dish' },
  { text: 'Order my usual', hint: 'From what you ordered before' },
];

export function Transcript() {
  const { messages, busy, send } = useGenie();
  const end = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: follows new messages, and the button added when a reply ends.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages, busy]);

  if (messages.length === 0) return <Welcome />;

  const liveCallId = findLiveCallId(messages);
  const isWaiting = busy && !isShowingProgress(messages.at(-1));
  return (
    <div className="overflow-y-auto">
      <div
        className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6"
        role="log"
        aria-label="Conversation"
      >
        {messages.map((message, index) => (
          <ChatMessage
            key={message.id}
            message={message}
            liveCallId={liveCallId}
            onConfirm={
              !busy && index === messages.length - 1
                ? () => send('Yes, place the order')
                : undefined
            }
          />
        ))}
        {isWaiting && <p className="text-ink-soft motion-safe:animate-pulse">Genie is thinking</p>}
        <div ref={end} />
      </div>
    </div>
  );
}

function Welcome() {
  const { send } = useGenie();
  return (
    <div className="flex overflow-y-auto">
      <div className="mx-auto mt-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:my-auto">
        <p className="heading text-4xl/tight text-balance sm:text-5xl/tight">
          What do you feel like eating?
        </p>
        <p className="mt-3 max-w-prose text-lg text-ink-soft">
          Ask in English, Hindi or Hinglish. You will see the full bill before anything is ordered.
        </p>
        <ul className="mt-8 grid gap-x-8 border-t border-steel-line sm:grid-cols-2">
          {STARTERS.map(({ text, hint }) => (
            <li key={text} className="border-b border-steel-line">
              <button
                type="button"
                className="group w-full py-3 text-left"
                onClick={() => send(text)}
              >
                <span className="block font-medium decoration-leaf underline-offset-4 group-hover:underline">
                  {text}
                </span>
                <span className="text-ink-soft">{hint}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Whether the newest message ends in streaming text or a running tool, which show activity. */
function isShowingProgress(message: UIMessage | undefined): boolean {
  if (message?.role !== 'assistant') return false;
  const isRunning = toolCallsIn(message).at(-1)?.outcome.status === 'running';
  return isRunning || message.parts.at(-1)?.type === 'text';
}
