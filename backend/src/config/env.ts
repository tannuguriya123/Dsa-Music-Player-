import dotenv from 'dotenv';
import { randomBytes } from 'crypto';
import { z } from 'zod';

dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const useDevelopmentSecret = (value: string | undefined): string | undefined => {
  if (nodeEnv === 'development' && (!value || /^(replace_|replace with)/i.test(value))) {
    return randomBytes(48).toString('hex');
  }
  return value;
};

const runtimeEnv = {
  ...process.env,
  JWT_ACCESS_SECRET: useDevelopmentSecret(process.env.JWT_ACCESS_SECRET),
  JWT_REFRESH_SECRET: useDevelopmentSecret(process.env.JWT_REFRESH_SECRET),
};

const envSchema = z.object({
  PORT: z.coerce.number().default(5000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  CORS_ORIGIN: z.string().default('*'),
});

const parsed = envSchema.safeParse(runtimeEnv);
if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
