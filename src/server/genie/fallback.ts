import type { createGoogle } from '@ai-sdk/google';

export type ChatModel = ReturnType<ReturnType<typeof createGoogle>>;
type CallOptions = Parameters<ChatModel['doStream']>[0];

/** Fails if the model has not begun to answer in time. Once it has, the reply may take longer. */
async function beginWithin<T>(
  ms: number,
  options: CallOptions,
  call: (options: CallOptions) => PromiseLike<T>,
): Promise<T> {
  const deadline = new AbortController();
  const timer = setTimeout(
    () => deadline.abort(new Error(`The model did not answer within ${ms} ms`)),
    ms,
  );
  const signals = [deadline.signal, options.abortSignal].filter((signal) => signal !== undefined);
  try {
    return await call({ ...options, abortSignal: AbortSignal.any(signals) });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One model that is really several: each call goes to the first that answers. Hosted models get
 * overloaded, and an overloaded one may accept a request and then never reply. The last model gets
 * more time, because after it there is nothing left to switch to.
 */
export function withFallback(
  models: [ChatModel, ...ChatModel[]],
  { answerMs, lastAnswerMs }: { answerMs: number; lastAnswerMs: number },
): ChatModel {
  async function firstToAnswer<T>(
    options: CallOptions,
    call: (model: ChatModel, options: CallOptions) => PromiseLike<T>,
  ): Promise<T> {
    let failure: unknown;
    for (const model of models) {
      try {
        const patience = model === models.at(-1) ? lastAnswerMs : answerMs;
        return await beginWithin(patience, options, (limited) => call(model, limited));
      } catch (error) {
        if (options.abortSignal?.aborted) throw error;
        console.warn(`${model.modelId} failed: ${error instanceof Error ? error.message : error}`);
        failure = error;
      }
    }
    throw failure;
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
