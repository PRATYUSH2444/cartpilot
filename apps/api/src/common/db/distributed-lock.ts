import mongoose, { Schema, Document, Model } from 'mongoose';

interface IDistributedLock extends Document {
  lockKey: string;
  ownerId: string;
  expiresAt: Date;
}

const DistributedLockSchema = new Schema<IDistributedLock>(
  {
    lockKey: { type: String, required: true, unique: true },
    ownerId: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: false }
);

DistributedLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const DistributedLockModel: Model<IDistributedLock> =
  mongoose.models.DistributedLock ||
  mongoose.model<IDistributedLock>('DistributedLock', DistributedLockSchema);

/**
 * Atomically acquires or renews a lease lock in MongoDB across all API instances.
 * Falls back to true when running disconnected unit tests.
 */
export async function acquireDistributedLock(
  lockKey: string,
  ownerId: string,
  ttlMs: number
): Promise<boolean> {
  if (mongoose.connection.readyState !== 1) {
    return true;
  }
  const now = new Date();
  const nextExpiry = new Date(now.getTime() + Math.max(1000, ttlMs));
  try {
    const acquired = await DistributedLockModel.findOneAndUpdate(
      {
        lockKey,
        $or: [{ expiresAt: { $lte: now } }, { ownerId }],
      },
      {
        $set: {
          lockKey,
          ownerId,
          expiresAt: nextExpiry,
        },
      },
      { upsert: true, returnDocument: 'after' }
    ).lean();
    return Boolean(acquired && acquired.ownerId === ownerId);
  } catch (err: any) {
    if (err?.code === 11000) {
      return false;
    }
    throw err;
  }
}

/**
 * Releases a distributed lease lock if currently owned by this instance.
 */
export async function releaseDistributedLock(lockKey: string, ownerId: string): Promise<void> {
  if (mongoose.connection.readyState !== 1) {
    return;
  }
  await DistributedLockModel.deleteOne({ lockKey, ownerId });
}
