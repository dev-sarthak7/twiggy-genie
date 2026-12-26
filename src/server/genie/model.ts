import { createGoogle, type GoogleLanguageModelOptions } from '@ai-sdk/google';
import { DomainError } from '../domain/errors';
import { env } from '../env';
import { type ChatModel, withFallback } from './fallback';

/** A healthy model starts answering in one to three seconds. */
const PATIENCE = { answerMs: 8_000, lastAnswerMs: 20_000 };

/** `observe` may wrap each underlying model, which is how the evals meter tokens per model. */
export function getGenieModel(
  observe: (model: ChatModel) => ChatModel = (model) => model,
): ChatModel {
  if (!env.GOOGLE_GENERATIVE_AI_API_KEY) {
    throw new DomainError(
      'MODEL_NOT_CONFIGURED',
      'Genie is not configured. Set GOOGLE_GENERATIVE_AI_API_KEY in .env and restart.',
    );
  }
  const google = createGoogle({ apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY });
  return withFallback(
    [observe(google(env.GENIE_MODEL)), observe(google(env.GENIE_BACKUP_MODEL))],
    PATIENCE,
  );
}

/** Ordering needs tool choice, not long reasoning, so thinking is kept short for latency. */
export const modelOptions = {
  google: { thinkingConfig: { thinkingLevel: 'low' } } satisfies GoogleLanguageModelOptions,
};
