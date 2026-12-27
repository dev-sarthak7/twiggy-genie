import type { ToolCall } from '@/lib/tool-outcome';
import { describeToolCall } from '@/lib/tool-trace';

const DOT_COLOURS = {
  running: 'bg-turmeric motion-safe:animate-pulse',
  ok: 'bg-leaf',
  failed: 'bg-chilli',
};

/** What Genie did, in order, joined by a line so it reads as one piece of work. */
export function ToolTraces({ calls }: { calls: ToolCall[] }) {
  return (
    <ol>
      {calls.map((call) => (
        <li
          key={call.id}
          className="relative pb-1 not-last:before:absolute not-last:before:top-4 not-last:before:-bottom-2 not-last:before:left-[3.5px] not-last:before:w-px not-last:before:bg-steel-line"
        >
          <ToolTrace call={call} />
        </li>
      ))}
    </ol>
  );
}

/** One line saying what Genie did. Opens to show the exact call and response. */
function ToolTrace({ call }: { call: ToolCall }) {
  const { action, result } = describeToolCall(call);
  const { outcome } = call;
  return (
    <details className="text-base text-ink-soft">
      <summary className="flex w-fit max-w-full list-none items-baseline gap-2.5 rounded-sm hover:text-ink [&::-webkit-details-marker]:hidden">
        <span className={`relative size-2 shrink-0 rounded-full ${DOT_COLOURS[outcome.status]}`} />
        <span>
          {action}
          {result && <>: {result}</>}
        </span>
      </summary>
      <pre className="mt-2 ml-4 max-h-72 overflow-auto rounded-md bg-steel p-3 text-sm whitespace-pre-wrap">
        {`${call.name}(${JSON.stringify(call.input, null, 2)})\n\n${JSON.stringify(outcome, null, 2)}`}
      </pre>
    </details>
  );
}
