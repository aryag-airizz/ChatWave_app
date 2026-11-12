import { z } from 'zod';

try {
  process.loadEnvFile('.env');
} catch {
  // No .env file: rely on the process environment (twelve-factor).
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  APP_URL: z.string().url().default('http://localhost:3000'),
  API_PUBLIC_URL: z.string().url().default('http://localhost:4000'),
  BETTER_AUTH_SECRET: z.string().min(16),
  ENCRYPTION_KEY: z.string().refine((v) => Buffer.from(v, 'base64').length === 32, {
    message: 'ENCRYPTION_KEY must be 32 bytes, base64 encoded',
  }),
  META_MODE: z.enum(['mock', 'live']).default('mock'),
  META_GRAPH_VERSION: z.string().default('v26.0'),
  STORAGE_DIR: z.string().default('./storage'),
  /** Comma-separated emails of AIRIZZ staff who may use the platform admin console. */
  PLATFORM_ADMIN_EMAILS: z
    .string()
    .default('')
    .transform((v) => v.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)),
  ALLOW_OPEN_SIGNUP: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export type Env = z.infer<typeof envSchema>;

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
}

export const env: Env = parsed.data;
