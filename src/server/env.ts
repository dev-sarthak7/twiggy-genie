import { z } from 'zod';

const blankAsUndefined = (value: unknown) => (value === '' ? undefined : value);

const envSchema = z.object({
  DATABASE_URL: z.preprocess(blankAsUndefined, z.string().optional()),
  GOOGLE_GENERATIVE_AI_API_KEY: z.preprocess(blankAsUndefined, z.string().optional()),
  GENIE_MODEL: z.preprocess(blankAsUndefined, z.string().default('gemini-3.5-flash-lite')),
  GENIE_BACKUP_MODEL: z.preprocess(blankAsUndefined, z.string().default('gemini-3.1-flash-lite')),
  SIMULATION_SPEED: z.preprocess(blankAsUndefined, z.coerce.number().positive().default(4)),
  CONFIRMATION_TTL_SECONDS: z.preprocess(
    blankAsUndefined,
    z.coerce.number().int().positive().default(600),
  ),
});

export const env = envSchema.parse(process.env);
