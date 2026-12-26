import { setTimeout as sleep } from 'node:timers/promises';
import { wrapLanguageModel } from 'ai';
import type { ChatModel } from '@/server/genie/fallback';

export interface TokenCount {
  calls: number;
  /** Input tokens billed at the full price. */
  input: number;
  cachedInput: number;
  /** Includes thinking tokens. */
  output: number;
}

/** Dollars per million tokens, paid tier. Source: ai.google.dev/gemini-api/docs/pricing, 26 Dec 2026. */
const PRICES: Record<string, Omit<TokenCount, 'calls'>> = {
  'gemini-3.5-flash-lite': { input: 0.3, cachedInput: 0.03, output: 2.5 },
  'gemini-3.1-flash-lite': { input: 0.25, cachedInput: 0.025, output: 1.5 },
};

export type Usage = Record<string, TokenCount>;

export function costOf(usage: Usage): number {
  return Object.entries(usage).reduce((sum, [model, tokens]) => {
    const price = PRICES[model];
    if (!price) throw new Error(`Add the price of ${model} to evals/meter.ts`);
    const { input, cachedInput, output } = tokens;
    const micros = input * price.input + cachedInput * price.cachedInput + output * price.output;
    return sum + micros / 1_000_000;
  }, 0);
}

/** Counts what each model used. A call the model never finished is not billed, so not counted. */
export class Meter {
  private usage: Usage = {};

  readonly observe = (model: ChatModel): ChatModel =>
    wrapLanguageModel({
      model,
      middleware: {
        specificationVersion: 'v4',
        wrapStream: async ({ doStream }) => {
          const { stream, ...rest } = await doStream();
          const counted = stream.pipeThrough(
            new TransformStream({
              transform: (part, controller) => {
                if (part.type === 'finish') this.record(model.modelId, part.usage);
                controller.enqueue(part);
              },
            }),
          );
          return { stream: counted, ...rest };
        },
      },
    });

  /** Returns the usage since the last call. */
  take(): Usage {
    const taken = this.usage;
    this.usage = {};
    return taken;
  }

  private record(
    modelId: string,
    { inputTokens, outputTokens }: { inputTokens: InputTokens; outputTokens: OutputTokens },
  ) {
    const entry = this.usage[modelId] ?? { calls: 0, input: 0, cachedInput: 0, output: 0 };
    const cached = inputTokens.cacheRead ?? 0;
    this.usage[modelId] = {
      calls: entry.calls + 1,
      input: entry.input + (inputTokens.total ?? 0) - cached,
      cachedInput: entry.cachedInput + cached,
      output: entry.output + (outputTokens.total ?? 0),
    };
  }
}

type InputTokens = { total?: number; cacheRead?: number };
type OutputTokens = { total?: number };

const WINDOW_MS = 61_000;

/** Keeps calls under a per-minute limit. The time spent waiting is reported, not hidden. */
export class Pacer {
  waitedMs = 0;
  private readonly startedAt: number[] = [];

  constructor(private readonly callsPerMinute: number) {}

  readonly pace = (model: ChatModel): ChatModel =>
    wrapLanguageModel({
      model,
      middleware: {
        specificationVersion: 'v4',
        wrapStream: async ({ doStream }) => {
          await this.waitForSlot();
          return doStream();
        },
      },
    });

  private async waitForSlot() {
    const oldest = this.startedAt.at(-this.callsPerMinute);
    const wait = oldest === undefined ? 0 : Math.max(0, oldest + WINDOW_MS - Date.now());
    if (wait > 0) await sleep(wait);
    this.waitedMs += wait;
    this.startedAt.push(Date.now());
  }
}
