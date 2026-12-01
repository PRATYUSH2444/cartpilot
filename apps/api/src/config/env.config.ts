import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const INSECURE_DEV_JWT_ACCESS = 'dev_jwt_access_secret_32_characters_long_key!';
const INSECURE_DEV_JWT_REFRESH = 'dev_jwt_refresh_secret_32_characters_long_key!';

const envSchema = z
  .object({
    PORT: z.coerce.number().default(5000),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    CORS_ORIGIN: z.string().default('http://localhost:5173'),
    CLIENT_ORIGIN: z.string().optional(),

    MONGODB_URI: z.string().default('mongodb://127.0.0.1:27017/cartpilot_dev'),

    JWT_ACCESS_SECRET: z.string().min(16).default(INSECURE_DEV_JWT_ACCESS),
    JWT_REFRESH_SECRET: z.string().min(16).default(INSECURE_DEV_JWT_REFRESH),
    JWT_ACCESS_EXPIRES_IN: z.string().default('30d'),
    JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),

    RAZORPAY_KEY_ID: z.string().default('rzp_test_placeholder'),
    RAZORPAY_KEY_SECRET: z.string().default('rzp_test_secret_placeholder'),
    RAZORPAY_WEBHOOK_SECRET: z.string().default('rzp_test_webhook_placeholder'),

    AI_PROVIDER: z.enum(['gemini', 'openai', 'mock']).default('gemini'),
    GEMINI_API_KEY: z.string().optional(),
    GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
    OPENAI_API_KEY: z.string().optional(),
    OPENAI_MODEL: z.string().default('gpt-4o-mini'),
    AI_TIMEOUT_MS: z.coerce.number().default(20000),

    RESEND_API_KEY: z.string().optional(),
    RESEND_FROM_EMAIL: z.string().default('CartPilot <onboarding@resend.dev>'),
    BREVO_API_KEY: z.string().optional(),
    BREVO_FROM_EMAIL: z.string().optional(),
    EMAIL_WEBHOOK_URL: z.string().optional(),
    EMAIL_WEBHOOK_SECRET: z.string().optional(),
    SUPPORT_TO_EMAIL: z.string().email().default('prakash.extra20@gmail.com'),
    SUPPORT_FROM_EMAIL: z.string().default('CartPilot Support <onboarding@resend.dev>'),

    TWILIO_ACCOUNT_SID: z.string().optional(),
    TWILIO_AUTH_TOKEN: z.string().optional(),
    TWILIO_PHONE_NUMBER: z.string().optional(),
    TWILIO_MESSAGING_SERVICE_SID: z.string().optional(),
    TWILIO_VERIFY_SERVICE_SID: z.string().optional(),

    GOOGLE_MAPS_API_KEY: z.string().optional(),

    CLERK_PUBLISHABLE_KEY: z.string().optional(),
    CLERK_SECRET_KEY: z.string().optional(),
    CLERK_WEBHOOK_SECRET: z.string().optional(),
    CLERK_SMS_WEBHOOK_SECRET: z.string().optional(),
    ADMIN_CLERK_USER_ID: z.string().optional(),

    RESERVATION_SWEEPER_INTERVAL_MS: z.coerce.number().default(60000),
    FEATURE_EMAIL_VERIFICATION: z.coerce.boolean().default(false),
    USE_IN_MEMORY_DB: z.coerce.boolean().default(false),
    FREE_DELIVERY_THRESHOLD_PAISE: z.coerce.number().default(50000),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      if (data.JWT_ACCESS_SECRET === INSECURE_DEV_JWT_ACCESS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'JWT_ACCESS_SECRET must be explicitly set to a cryptographically secure random value in production',
          path: ['JWT_ACCESS_SECRET'],
        });
      }
      if (data.JWT_REFRESH_SECRET === INSECURE_DEV_JWT_REFRESH) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'JWT_REFRESH_SECRET must be explicitly set to a cryptographically secure random value in production',
          path: ['JWT_REFRESH_SECRET'],
        });
      }
      if (data.MONGODB_URI.includes('127.0.0.1:27017/cartpilot_dev')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'MONGODB_URI must point to a production database cluster in production',
          path: ['MONGODB_URI'],
        });
      }
      if (data.AI_PROVIDER === 'mock') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'AI_PROVIDER cannot be set to "mock" in production. A real LLM provider must be configured.',
          path: ['AI_PROVIDER'],
        });
      }
    }
  });

const cleanEnvValue = (val: unknown): unknown => {
  if (typeof val === 'string') {
    // Strip accidental leading and trailing single/double quotes, and whitespace
    return val.trim().replace(/^['"]|['"]$/g, '').trim();
  }
  return val;
};

const sanitizedProcessEnv: Record<string, any> = {};
for (const [key, value] of Object.entries(process.env)) {
  sanitizedProcessEnv[key] = cleanEnvValue(value);
}

const parsedEnv = envSchema.safeParse(sanitizedProcessEnv);

if (!parsedEnv.success) {
  console.error('❌ FATAL: Invalid environment variable configuration:');
  console.error(JSON.stringify(parsedEnv.error.format(), null, 2));
  process.exit(1);
}

export const env = {
  ...parsedEnv.data,
  isProduction: parsedEnv.data.NODE_ENV === 'production',
};
export type EnvConfig = typeof env;
