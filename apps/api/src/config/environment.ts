import { z } from 'zod';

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
});

export type Environment = z.infer<typeof environmentSchema>;

export function parseEnvironment(input: Record<string, unknown>): Environment {
  return environmentSchema.parse(input);
}
