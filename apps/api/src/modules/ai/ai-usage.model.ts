import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IModelUsageBreakdown {
  calls: number;
  successes: number;
  errors: number;
  rateLimit429: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  totalTokens: number;
  lastError?: string;
  lastErrorAt?: Date;
}

export interface IAiUsageDaily extends Document {
  _id: mongoose.Types.ObjectId;
  dateKey: string; // YYYY-MM-DD (UTC / PT tracking)
  callsTotal: number;
  guardBlocked: number;
  outOfScopeBlocked: number;
  routerHits: number;
  libraryHits: number;
  cacheHits: number;
  geminiCalls: number;
  degradedFallbacks: number;
  errorsTotal: number;
  rateLimit429Count: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  totalTokens: number;
  byModel: Record<string, IModelUsageBreakdown>;
  createdAt: Date;
  updatedAt: Date;
}

const AiUsageDailySchema = new Schema<IAiUsageDaily>(
  {
    dateKey: { type: String, required: true, unique: true, trim: true },
    callsTotal: { type: Number, default: 0 },
    guardBlocked: { type: Number, default: 0 },
    outOfScopeBlocked: { type: Number, default: 0 },
    routerHits: { type: Number, default: 0 },
    libraryHits: { type: Number, default: 0 },
    cacheHits: { type: Number, default: 0 },
    geminiCalls: { type: Number, default: 0 },
    degradedFallbacks: { type: Number, default: 0 },
    errorsTotal: { type: Number, default: 0 },
    rateLimit429Count: { type: Number, default: 0 },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    cachedTokens: { type: Number, default: 0 },
    totalTokens: { type: Number, default: 0 },
    byModel: { type: Schema.Types.Mixed, default: {} },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: 'ai_usage',
  }
);

export interface IAiUserDailyUsage extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  dateKey: string;
  messagesToday: number;
  geminiCallsToday: number;
  expiresAt: Date;
}

const AiUserDailyUsageSchema = new Schema<IAiUserDailyUsage>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    dateKey: { type: String, required: true },
    messagesToday: { type: Number, default: 0 },
    geminiCallsToday: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: 'ai_user_usage',
  }
);

AiUserDailyUsageSchema.index({ userId: 1, dateKey: 1 }, { unique: true });
AiUserDailyUsageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export interface IAiModelHealth extends Document {
  _id: mongoose.Types.ObjectId;
  modelName: string;
  consecutiveFailures: number;
  circuitOpenUntil?: Date;
  exhaustedUntil?: Date; // Midnight Pacific Time reset on per-day 429s
  lastStatus?: number;
  lastError?: string;
  updatedAt: Date;
}

const AiModelHealthSchema = new Schema<IAiModelHealth>(
  {
    modelName: { type: String, required: true, unique: true, trim: true },
    consecutiveFailures: { type: Number, default: 0 },
    circuitOpenUntil: { type: Date, default: undefined },
    exhaustedUntil: { type: Date, default: undefined },
    lastStatus: { type: Number, default: undefined },
    lastError: { type: String, default: undefined },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: 'ai_model_health',
  }
);

export const AiUsageModel: Model<IAiUsageDaily> =
  mongoose.models.AiUsageDaily || mongoose.model<IAiUsageDaily>('AiUsageDaily', AiUsageDailySchema);

export const AiUserDailyUsageModel: Model<IAiUserDailyUsage> =
  mongoose.models.AiUserDailyUsage ||
  mongoose.model<IAiUserDailyUsage>('AiUserDailyUsage', AiUserDailyUsageSchema);

export const AiModelHealthModel: Model<IAiModelHealth> =
  mongoose.models.AiModelHealth ||
  mongoose.model<IAiModelHealth>('AiModelHealth', AiModelHealthSchema);
