import type { ToolCall } from '@/lib/tool-outcome';
import { describeToolCall } from '@/lib/tool-trace';

const DOT_COLOURS = {
  running: 'bg-turmeric motion-safe:animate-pulse',
  ok: 'bg-leaf',
  failed: 'bg-chilli',
};

/** One line saying what Genie did. Opens to show the exact call and response. */
export function ToolTrace({ call }: { call: ToolCall }) {
  const { action, result } = describeToolCall(call);
  const { outcome } = call;
  return (
    <details className="text-base text-ink-soft">
      <summary className="flex w-fit max-w-full list-none items-baseline gap-2.5 rounded-sm hover:text-ink [&::-webkit-details-marker]:hidden">
        <span className={`size-2 shrink-0 rounded-full ${DOT_COLOURS[outcome.status]}`} />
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
