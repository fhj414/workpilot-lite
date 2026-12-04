import { z } from 'zod';

const optionalTrimmedString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().min(1).optional(),
);

const optionalUrl = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.url().optional(),
);

const environmentSchema = z.object({
  DATABASE_URL: z.url(),
  API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  WEB_ORIGIN: z.url().refine((value) => {
    const origin = new URL(value);
    return (
      origin.protocol === 'http:' &&
      (origin.hostname === 'localhost' || origin.hostname === '127.0.0.1')
    );
  }, 'WEB_ORIGIN must be a local HTTP origin'),
  DEMO_TENANT_ID: z.string().trim().min(1),
  DEMO_USER_ID: z.string().trim().min(1),
  LLM_API_KEY: optionalTrimmedString,
  LLM_BASE_URL: optionalUrl,
  LLM_MODEL: optionalTrimmedString,
  LLM_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(30_000),
  LLM_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(2),
});

export type Environment = z.infer<typeof environmentSchema>;

export function parseEnvironment(input: Record<string, unknown>): Environment {
  return environmentSchema.parse(input);
}
