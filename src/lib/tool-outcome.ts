import {
  type DynamicToolUIPart,
  getToolName,
  isToolUIPart,
  type ToolUIPart,
  type UIMessage,
} from 'ai';

/** What a tool call led to, reduced to what the chat UI and the confirmation gate need. */
export type ToolOutcome =
  | { status: 'running' }
  | { status: 'ok'; data: Record<string, unknown> }
  | { status: 'failed'; code: string; message: string; details: Record<string, unknown> };

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
  outcome: ToolOutcome;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const unknownFailure = (message = 'The tool call failed.'): ToolOutcome => ({
  status: 'failed',
  code: 'UNKNOWN',
  message,
  details: {},
});

/** Twiggy tools report failures as `{"error":{"code","message",...}}` in the first text block. */
function parseFailure(content: unknown): ToolOutcome {
  const text = Array.isArray(content) && isRecord(content[0]) ? content[0].text : undefined;
  if (typeof text !== 'string') return unknownFailure();
  try {
    const { code, message, ...details } = JSON.parse(text).error;
    return { status: 'failed', code: String(code), message: String(message), details };
  } catch {
    // Raised by the MCP SDK itself, for example when arguments fail schema validation.
    return { status: 'failed', code: 'INVALID_INPUT', message: text, details: {} };
  }
}

function toOutcome(part: ToolUIPart | DynamicToolUIPart): ToolOutcome {
  if (part.state === 'output-error') return unknownFailure(part.errorText);
  if (part.state !== 'output-available') return { status: 'running' };
  if (!isRecord(part.output)) return unknownFailure();
  const { isError, content, structuredContent } = part.output;
  if (isError || !isRecord(structuredContent)) return parseFailure(content);
  return { status: 'ok', data: structuredContent };
}

export function toToolCall(part: UIMessage['parts'][number]): ToolCall | null {
  if (!isToolUIPart(part)) return null;
  return {
    id: part.toolCallId,
    name: getToolName(part),
    input: isRecord(part.input) ? part.input : {},
    outcome: toOutcome(part),
  };
}

export const toolCallsIn = (message: UIMessage): ToolCall[] =>
  message.parts.map(toToolCall).filter((call) => call !== null);

export const textOf = (message: UIMessage): string =>
  message.parts.map((part) => (part.type === 'text' ? part.text : '')).join('');

/** Whether a reply said or did anything. A turn that failed before either is safe to repeat. */
export const hasContent = (reply: UIMessage): boolean =>
  textOf(reply) !== '' || toolCallsIn(reply).some(({ outcome }) => outcome.status !== 'running');
