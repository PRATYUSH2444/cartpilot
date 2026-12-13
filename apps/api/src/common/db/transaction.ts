import mongoose, { ClientSession } from 'mongoose';
import { logger } from '../logging/logger.js';

/**
 * Executes an asynchronous database operation inside a multi-document ACID transaction
 * when running on a MongoDB replica set / Atlas cluster, falling back seamlessly on
 * standalone instances while preserving atomic conditional query guards.
 */
export async function withMongoTransaction<T>(
  work: (session?: ClientSession) => Promise<T>
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err: any) {
    const msg = String(err?.message || '');
    const origMsg = String(err?.originalError?.message || err?.cause?.message || '');
    const isStandaloneTopology =
      err?.code === 20 ||
      err?.originalError?.code === 20 ||
      err?.cause?.code === 20 ||
      /Transaction numbers are only allowed on a replica set|does not support transactions|does not support retryable writes/i.test(
        `${msg} ${origMsg}`
      );

    if (isStandaloneTopology) {
      logger.debug(
        'Standalone MongoDB topology detected; running atomic guarded operation without multi-doc session'
      );
      return work(undefined);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}
