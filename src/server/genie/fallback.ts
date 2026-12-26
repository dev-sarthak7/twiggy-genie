import type { createGoogle } from '@ai-sdk/google';

export type ChatModel = ReturnType<ReturnType<typeof createGoogle>>;
type CallOptions = Parameters<ChatModel['doStream']>[0];

interface Patience {
  /** How long a silent model gets before the next one is asked as well. */
  nextAfterMs: number;
  /** How long the user waits in total before the call fails. */
  giveUpAfterMs: number;
}

/**
 * One model that is really several: each call goes to the first that answers. A hosted model may
 * refuse a request, or accept it and stay silent for half a minute. A refusal moves on at once. A
 * silent model is left running while the next is asked, because either may be about to answer.
 * List a model twice to give it a second chance: the same request can take 1 second or 20.
 */
export function withFallback(
  models: [ChatModel, ...ChatModel[]],
  { nextAfterMs, giveUpAfterMs }: Patience,
): ChatModel {
  function firstToAnswer<T>(
    options: CallOptions,
    call: (model: ChatModel, options: CallOptions) => PromiseLike<T>,
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const waiting = [...models];
      const running = new Set<AbortController>();
      let settled = false;
      let nextTimer: NodeJS.Timeout | undefined;
      const giveUpTimer = setTimeout(
        () => settle(() => reject(new Error(`No model answered within ${giveUpAfterMs} ms`))),
        giveUpAfterMs,
      );

      function settle(finish: () => void) {
        if (settled) return;
        settled = true;
        clearTimeout(nextTimer);
        clearTimeout(giveUpTimer);
        finish();
        for (const attempt of running) attempt.abort();
      }

      async function askNext() {
        clearTimeout(nextTimer);
        const model = waiting.shift();
        if (!model) return;
        if (waiting.length > 0) nextTimer = setTimeout(askNext, nextAfterMs);

        const attempt = new AbortController();
        running.add(attempt);
        const signals = [attempt.signal, options.abortSignal].filter((s) => s !== undefined);
        try {
          const answer = await call(model, { ...options, abortSignal: AbortSignal.any(signals) });
          // The winner is still streaming its reply, so it must not be aborted with the rest.
          running.delete(attempt);
          settle(() => resolve(answer));
        } catch (error) {
          running.delete(attempt);
          if (settled) return;
          if (options.abortSignal?.aborted) return settle(() => reject(error));
          console.warn(
            `${model.modelId} failed: ${error instanceof Error ? error.message : error}`,
          );
          if (waiting.length > 0) void askNext();
          else if (running.size === 0) settle(() => reject(error));
        }
      }

      void askNext();
    });
  }

  const [primary] = models;
  return {
    specificationVersion: primary.specificationVersion,
    provider: primary.provider,
    modelId: primary.modelId,
    supportedUrls: primary.supportedUrls,
    doGenerate: (options) => firstToAnswer(options, (model, limited) => model.doGenerate(limited)),
    doStream: (options) => firstToAnswer(options, (model, limited) => model.doStream(limited)),
  };
}
