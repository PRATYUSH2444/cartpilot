import crypto from 'crypto';
import mongoose, { Schema, Model } from 'mongoose';
import { env } from '../../config/env.config.js';
import { LLMFactory } from '../../integrations/llm/llm-factory.js';
import { EmailService, hasVerifiedCustomDomain } from '../../integrations/email/email-adapter.js';
import { assertSafePublicUrlAsync } from '../../common/http/http-client.js';
import { logger } from '../../common/logging/logger.js';

const ENC_V1_PREFIX = 'enc:v1:';
const ENC_V2_PREFIX = 'enc:v2:';

function getLegacySettingsKey(): Buffer {
  return crypto.createHash('sha256').update(env.JWT_ACCESS_SECRET).digest();
}

function getSettingsKey(): Buffer {
  const baseSecret =
    process.env.SETTINGS_ENCRYPTION_KEY?.trim() ||
    env.JWT_ACCESS_SECRET ||
    'cartpilot-settings-fallback';
  return Buffer.from(
    crypto.hkdfSync(
      'sha256',
      Buffer.from(baseSecret, 'utf8'),
      Buffer.from('cartpilot-settings-salt', 'utf8'),
      Buffer.from('cartpilot-settings-v2', 'utf8'),
      32
    )
  );
}

function encryptSecret(value: string): string {
  if (!value || value.startsWith(ENC_V2_PREFIX) || value.startsWith(ENC_V1_PREFIX)) return value;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getSettingsKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_V2_PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptSecret(value?: string): string | undefined {
  if (!value) return value;
  const isV2 = value.startsWith(ENC_V2_PREFIX);
  const isV1 = value.startsWith(ENC_V1_PREFIX);
  if (!isV2 && !isV1) return value;
  try {
    const prefix = isV2 ? ENC_V2_PREFIX : ENC_V1_PREFIX;
    const parts = value.slice(prefix.length).split(':');
    if (parts.length !== 3) return undefined;
    const iv = Buffer.from(parts[0]!, 'hex');
    const tag = Buffer.from(parts[1]!, 'hex');
    const data = Buffer.from(parts[2]!, 'hex');
    const key = isV2 ? getSettingsKey() : getLegacySettingsKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return undefined;
  }
}

export interface IntegrationStatus {
  service: string;
  category: 'DATABASE' | 'AI' | 'PAYMENTS' | 'EMAIL' | 'SMS' | 'MAPS';
  status: 'CONNECTED' | 'CONFIGURED' | 'UNCONFIGURED' | 'ERROR';
  provider: string;
  details: string;
  isLive: boolean;
  isConfigured: boolean;
  maskedKey?: string;
}

interface ISystemSetting {
  key: string;
  brevoApiKey?: string;
  brevoFromEmail?: string;
  resendApiKey?: string;
  resendFromEmail?: string;
  supportToEmail?: string;
  emailWebhookUrl?: string;
  emailWebhookSecret?: string;
  geminiApiKey?: string;
  openaiApiKey?: string;
  aiProvider?: 'gemini' | 'openai';
  updatedAt: Date;
}

const SystemSettingSchema = new Schema<ISystemSetting>(
  {
    key: { type: String, required: true, unique: true },
    brevoApiKey: { type: String },
    brevoFromEmail: { type: String },
    resendApiKey: { type: String },
    resendFromEmail: { type: String },
    supportToEmail: { type: String },
    emailWebhookUrl: { type: String },
    emailWebhookSecret: { type: String },
    geminiApiKey: { type: String },
    openaiApiKey: { type: String },
    aiProvider: { type: String, enum: ['gemini', 'openai'] },
  },
  { timestamps: true, versionKey: false }
);

const SystemSettingModel: Model<ISystemSetting> =
  mongoose.models.SystemSetting ||
  mongoose.model<ISystemSetting>('SystemSetting', SystemSettingSchema);

const maskSecret = (val?: string): string | undefined => {
  if (!val || val.trim().length < 8) return undefined;
  const trimmed = val.trim();
  return `${trimmed.slice(0, 6)}••••${trimmed.slice(-4)}`;
};

export class SystemService {
  /**
   * Loads persisted runtime integration keys/settings from MongoDB on server startup.
   */
  public static async loadPersistedConfig(): Promise<void> {
    if (mongoose.connection.readyState !== 1) return;
    try {
      const doc = await SystemSettingModel.findOne({ key: 'runtime_integrations' }).lean();
      if (!doc) return;

      const brevoKey = decryptSecret(doc.brevoApiKey);
      const resendKey = decryptSecret(doc.resendApiKey);
      const webhookSecret = decryptSecret(doc.emailWebhookSecret);
      const geminiKey = decryptSecret(doc.geminiApiKey);
      const openaiKey = decryptSecret(doc.openaiApiKey);

      if (brevoKey) (env as any).BREVO_API_KEY = brevoKey;
      if (doc.brevoFromEmail) (env as any).BREVO_FROM_EMAIL = doc.brevoFromEmail;
      if (resendKey) (env as any).RESEND_API_KEY = resendKey;
      if (doc.resendFromEmail) {
        (env as any).RESEND_FROM_EMAIL = doc.resendFromEmail;
        (env as any).SUPPORT_FROM_EMAIL = doc.resendFromEmail;
      }
      if (doc.supportToEmail) (env as any).SUPPORT_TO_EMAIL = doc.supportToEmail;
      if (doc.emailWebhookUrl) (env as any).EMAIL_WEBHOOK_URL = doc.emailWebhookUrl;
      if (webhookSecret) (env as any).EMAIL_WEBHOOK_SECRET = webhookSecret;
      if (geminiKey) LLMFactory.setRuntimeKey('gemini', geminiKey);
      if (openaiKey) LLMFactory.setRuntimeKey('openai', openaiKey);

      EmailService.resetAdapter();
      logger.info('Loaded persisted runtime integration configuration from MongoDB');
    } catch (err) {
      logger.warn({ err }, 'Could not load persisted runtime integrations');
    }
  }

  public static async getIntegrationsStatus(): Promise<IntegrationStatus[]> {
    const dbState = mongoose.connection.readyState;
    const isDbConnected = dbState === 1;

    // 1. Database
    const dbStatus: IntegrationStatus = {
      service: 'Primary Database',
      category: 'DATABASE',
      status: isDbConnected ? 'CONNECTED' : 'ERROR',
      provider: 'MongoDB',
      details: isDbConnected
        ? 'Connected to primary database cluster (Operational & Healthy)'
        : 'Database cluster is unreachable or disconnected',
      isLive: isDbConnected,
      isConfigured: isDbConnected,
    };

    // 2. AI / LLM
    const geminiKey = env.GEMINI_API_KEY;
    const openaiKey = env.OPENAI_API_KEY;
    const hasGemini = Boolean(
      geminiKey && geminiKey.trim() && geminiKey !== 'your_gemini_api_key_here'
    );
    const hasOpenAI = Boolean(
      openaiKey && openaiKey.trim() && openaiKey !== 'your_openai_api_key_here'
    );

    let aiStatus: IntegrationStatus;
    if (env.AI_PROVIDER === 'gemini' && hasGemini) {
      aiStatus = {
        service: 'Generative AI Engine',
        category: 'AI',
        status: 'CONNECTED',
        provider: `Google Gemini (${env.GEMINI_MODELS || env.GEMINI_MODEL})`,
        details:
          'Grounded @google/genai NLU cascade active (6-layer pipeline: 0-token rule router, 140+ dish library, ai_cache, Gemini lite cascade, degraded catalog search)',
        isLive: true,
        isConfigured: true,
        maskedKey: maskSecret(geminiKey),
      };
    } else if (env.AI_PROVIDER === 'openai' && hasOpenAI) {
      aiStatus = {
        service: 'Generative AI Engine',
        category: 'AI',
        status: 'CONNECTED',
        provider: `OpenAI (${env.OPENAI_MODEL})`,
        details: 'Live inference active with native function calling and tool execution',
        isLive: true,
        isConfigured: true,
        maskedKey: maskSecret(openaiKey),
      };
    } else {
      aiStatus = {
        service: 'Generative AI Engine',
        category: 'AI',
        status: 'UNCONFIGURED',
        provider: env.AI_PROVIDER === 'openai' ? 'OpenAI' : 'Google Gemini',
        details:
          'API key is unconfigured. Configure key in Admin Settings to activate real AI reasoning.',
        isLive: false,
        isConfigured: false,
      };
    }

    // 3. Payments
    const isLiveRazorpay =
      Boolean(env.RAZORPAY_KEY_ID) &&
      !env.RAZORPAY_KEY_ID.includes('placeholder') &&
      env.RAZORPAY_KEY_ID.startsWith('rzp_');

    const paymentStatus: IntegrationStatus = {
      service: 'Payment Gateway',
      category: 'PAYMENTS',
      status: isLiveRazorpay ? 'CONFIGURED' : 'UNCONFIGURED',
      provider: 'Razorpay',
      details: isLiveRazorpay
        ? 'Payment gateway active with cryptographic HMAC signature verification'
        : 'Running in simulated test transaction mode (Placeholder keys)',
      isLive: isLiveRazorpay,
      isConfigured: isLiveRazorpay,
    };

    // 4. Email
    const hasBrevo = Boolean(
      env.BREVO_API_KEY &&
      env.BREVO_API_KEY.trim() &&
      env.BREVO_API_KEY !== 'your_brevo_api_key_here'
    );
    const hasWebhook = Boolean(
      env.EMAIL_WEBHOOK_URL && /^https?:\/\//i.test(env.EMAIL_WEBHOOK_URL.trim())
    );
    const hasResend = Boolean(
      env.RESEND_API_KEY &&
      env.RESEND_API_KEY.trim() &&
      env.RESEND_API_KEY !== 'your_resend_api_key_here'
    );
    const resendHasCustomDomain = hasResend && hasVerifiedCustomDomain(env.RESEND_FROM_EMAIL);

    let emailStatus: IntegrationStatus;
    if (hasBrevo) {
      const sender = env.BREVO_FROM_EMAIL || env.SUPPORT_TO_EMAIL;
      emailStatus = {
        service: 'Transactional Email',
        category: 'EMAIL',
        status: 'CONNECTED',
        provider: 'Brevo HTTPS API',
        details: `Live delivery to ALL customer & support recipients enabled (Sender: ${sender} | Support To: ${env.SUPPORT_TO_EMAIL})`,
        isLive: true,
        isConfigured: true,
        maskedKey: maskSecret(env.BREVO_API_KEY),
      };
    } else if (hasWebhook) {
      emailStatus = {
        service: 'Transactional Email',
        category: 'EMAIL',
        status: 'CONNECTED',
        provider: 'HTTPS Mail Relay (Gmail / Apps Script)',
        details: `Live delivery to ALL recipients active via HTTPS Webhook (Support To: ${env.SUPPORT_TO_EMAIL})`,
        isLive: true,
        isConfigured: true,
      };
    } else if (resendHasCustomDomain) {
      emailStatus = {
        service: 'Transactional Email',
        category: 'EMAIL',
        status: 'CONNECTED',
        provider: 'Resend (Verified Domain)',
        details: `Live delivery active from ${env.RESEND_FROM_EMAIL} (Support To: ${env.SUPPORT_TO_EMAIL})`,
        isLive: true,
        isConfigured: true,
        maskedKey: maskSecret(env.RESEND_API_KEY),
      };
    } else if (hasResend) {
      emailStatus = {
        service: 'Transactional Email',
        category: 'EMAIL',
        status: 'CONFIGURED',
        provider: 'Resend Sandbox (Owner-Only Mode)',
        details: `onboarding@resend.dev blocks external recipients (customers & ${env.SUPPORT_TO_EMAIL}). Add Brevo Key, Gmail Relay URL, or a verified Resend domain below.`,
        isLive: false,
        isConfigured: true,
        maskedKey: maskSecret(env.RESEND_API_KEY),
      };
    } else {
      emailStatus = {
        service: 'Transactional Email',
        category: 'EMAIL',
        status: 'UNCONFIGURED',
        provider: 'Console Fallback',
        details:
          'No email carrier configured. Configure Brevo, Resend (custom domain), or HTTPS Mail Relay below.',
        isLive: false,
        isConfigured: false,
      };
    }

    // 5. SMS / OTP
    const hasTwilio = Boolean(
      env.TWILIO_ACCOUNT_SID &&
      env.TWILIO_AUTH_TOKEN &&
      (env.TWILIO_PHONE_NUMBER || env.TWILIO_MESSAGING_SERVICE_SID || env.TWILIO_VERIFY_SERVICE_SID)
    );
    const smsStatus: IntegrationStatus = {
      service: 'SMS / OTP Carrier',
      category: 'SMS',
      status: hasTwilio ? 'CONFIGURED' : 'UNCONFIGURED',
      provider: 'Twilio',
      details: hasTwilio
        ? 'Carrier SMS dispatch active for mobile verification OTPs'
        : 'Development OTP generation active. Configure Twilio SID & Token for carrier SMS.',
      isLive: hasTwilio,
      isConfigured: hasTwilio,
    };

    // 6. Maps & Geocoding
    const hasGoogleMaps = Boolean(
      env.GOOGLE_MAPS_API_KEY && env.GOOGLE_MAPS_API_KEY !== 'your_google_maps_key_here'
    );
    const mapsStatus: IntegrationStatus = {
      service: 'Maps & Geocoding',
      category: 'MAPS',
      status: 'CONNECTED',
      provider: hasGoogleMaps ? 'Google Maps Platform' : 'OpenStreetMap Nominatim',
      details: hasGoogleMaps
        ? 'Google Maps Geocoding & Distance Matrix active'
        : 'OpenStreetMap Nominatim active (No API key needed, real coordinates)',
      isLive: true,
      isConfigured: true,
    };

    return [dbStatus, aiStatus, paymentStatus, emailStatus, smsStatus, mapsStatus];
  }

  public static async testLLMConnection(
    provider: 'gemini' | 'openai',
    apiKey: string
  ): Promise<{ success: boolean; message: string; latencyMs: number }> {
    return LLMFactory.testProvider(provider, apiKey);
  }

  public static setRuntimeKey(provider: 'gemini' | 'openai', apiKey: string): void {
    LLMFactory.setRuntimeKey(provider, apiKey);
    if (mongoose.connection.readyState === 1) {
      const encryptedKey = encryptSecret(apiKey.trim());
      const updateField =
        provider === 'gemini'
          ? { geminiApiKey: encryptedKey, aiProvider: 'gemini' }
          : { openaiApiKey: encryptedKey, aiProvider: 'openai' };
      void SystemSettingModel.findOneAndUpdate(
        { key: 'runtime_integrations' },
        { $set: updateField },
        { upsert: true }
      ).catch(() => {});
    }
  }

  public static async setEmailConfig(params: {
    provider: 'brevo' | 'resend' | 'webhook' | 'support';
    apiKey?: string;
    fromEmail?: string;
    supportToEmail?: string;
    webhookUrl?: string;
    webhookSecret?: string;
  }): Promise<{ message: string; activeCarrier: string }> {
    const updates: Partial<ISystemSetting> = {};

    if (params.supportToEmail?.trim()) {
      (env as any).SUPPORT_TO_EMAIL = params.supportToEmail.trim();
      updates.supportToEmail = params.supportToEmail.trim();
    }

    if (params.provider === 'brevo') {
      if (params.apiKey?.trim()) {
        const clean = params.apiKey.trim();
        (env as any).BREVO_API_KEY = clean;
        updates.brevoApiKey = encryptSecret(clean);
      }
      if (params.fromEmail?.trim()) {
        (env as any).BREVO_FROM_EMAIL = params.fromEmail.trim();
        updates.brevoFromEmail = params.fromEmail.trim();
      }
    } else if (params.provider === 'resend') {
      if (params.apiKey?.trim()) {
        const clean = params.apiKey.trim();
        (env as any).RESEND_API_KEY = clean;
        updates.resendApiKey = encryptSecret(clean);
      }
      if (params.fromEmail?.trim()) {
        (env as any).RESEND_FROM_EMAIL = params.fromEmail.trim();
        (env as any).SUPPORT_FROM_EMAIL = params.fromEmail.trim();
        updates.resendFromEmail = params.fromEmail.trim();
      }
    } else if (params.provider === 'webhook') {
      if (params.webhookUrl?.trim()) {
        const safeUrl = (await assertSafePublicUrlAsync(params.webhookUrl)).toString();
        (env as any).EMAIL_WEBHOOK_URL = safeUrl;
        updates.emailWebhookUrl = safeUrl;
      }
      if (typeof params.webhookSecret === 'string') {
        const cleanSecret = params.webhookSecret.trim();
        (env as any).EMAIL_WEBHOOK_SECRET = cleanSecret;
        updates.emailWebhookSecret = cleanSecret ? encryptSecret(cleanSecret) : '';
      }
    }

    EmailService.resetAdapter();

    if (mongoose.connection.readyState === 1 && Object.keys(updates).length > 0) {
      await SystemSettingModel.findOneAndUpdate(
        { key: 'runtime_integrations' },
        { $set: updates },
        { upsert: true }
      );
    }

    return {
      message: `Email carrier settings updated for ${params.provider.toUpperCase()}`,
      activeCarrier: params.provider,
    };
  }
}
