import { connectDatabase, disconnectDatabase } from '../../database/connection.js';
import { logger } from '../../common/logging/logger.js';
import { StockReservationModel } from '../../modules/inventory/stock-reservation.model.js';
import { WalletTopupIntentModel } from '../../modules/wallet/wallet-topup-intent.model.js';
import { UserModel } from '../../modules/users/user.model.js';
import { AddressModel } from '../../modules/users/address.model.js';
import { PaymentModel } from '../../modules/payments/payment.model.js';
import { OutboxEventModel } from '../../modules/realtime/outbox.model.js';
import { OrderModel } from '../../modules/orders/order.model.js';
import { InventoryLedgerModel } from '../../modules/inventory/inventory-ledger.model.js';
import { OtpVerificationModel } from '../../modules/auth/otp.model.js';

/**
 * Idempotent Phase 2 migration:
 * 1. Drops legacy unconditional TTL index `expiresAt_1` on `stock_reservations` & `wallet_topup_intents`
 *    if present without a partialFilterExpression.
 * 2. Normalizes empty-string `User.phone` values to unset so the partial unique index applies safely.
 * 3. Deduplicates multiple `isDefault: true` addresses per user (preserving most recently updated default).
 * 4. Calls `syncIndexes()` across Phase 2 hardened collections.
 */
export async function runPhase2IndexMigration(): Promise<{
  droppedLegacyReservationTtl: boolean;
  droppedLegacyTopupTtl: boolean;
  normalizedEmptyPhones: number;
  deduplicatedDefaultAddresses: number;
}> {
  let droppedLegacyReservationTtl = false;
  let droppedLegacyTopupTtl = false;

  const dropUnconditionalExpiresAtTtl = async (collection: {
    indexes: () => Promise<Array<Record<string, any>>>;
    dropIndex: (name: string) => Promise<unknown>;
  }): Promise<boolean> => {
    try {
      const existingIndexes = await collection.indexes();
      for (const idx of existingIndexes) {
        if (
          idx.name &&
          idx.key &&
          'expiresAt' in idx.key &&
          typeof idx.expireAfterSeconds === 'number' &&
          !idx.partialFilterExpression
        ) {
          await collection.dropIndex(idx.name);
          return true;
        }
      }
    } catch (err: any) {
      if (err?.codeName !== 'NamespaceNotFound' && err?.code !== 26) {
        throw err;
      }
    }
    return false;
  };

  droppedLegacyReservationTtl = await dropUnconditionalExpiresAtTtl(
    StockReservationModel.collection
  );
  droppedLegacyTopupTtl = await dropUnconditionalExpiresAtTtl(WalletTopupIntentModel.collection);

  const phoneCleanup = await UserModel.updateMany({ phone: '' }, { $unset: { phone: 1 } });
  const normalizedEmptyPhones = phoneCleanup.modifiedCount || 0;

  let deduplicatedDefaultAddresses = 0;
  const dupDefaults = await AddressModel.aggregate([
    { $match: { isDefault: true } },
    { $sort: { updatedAt: -1 } },
    { $group: { _id: '$userId', ids: { $push: '$_id' }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
  ]);

  for (const row of dupDefaults) {
    const [, ...demoteIds] = row.ids;
    if (demoteIds.length > 0) {
      const res = await AddressModel.updateMany(
        { _id: { $in: demoteIds } },
        { $set: { isDefault: false } }
      );
      deduplicatedDefaultAddresses += res.modifiedCount || 0;
    }
  }

  await Promise.all([
    StockReservationModel.syncIndexes(),
    WalletTopupIntentModel.syncIndexes(),
    UserModel.syncIndexes(),
    AddressModel.syncIndexes(),
    PaymentModel.syncIndexes(),
    OutboxEventModel.syncIndexes(),
    OrderModel.syncIndexes(),
    InventoryLedgerModel.syncIndexes(),
    OtpVerificationModel.syncIndexes(),
  ]);

  return {
    droppedLegacyReservationTtl,
    droppedLegacyTopupTtl,
    normalizedEmptyPhones,
    deduplicatedDefaultAddresses,
  };
}

// Execute when run directly via CLI (`tsx src/scripts/migrations/phase-02-indexes-and-ttl.ts`)
const isDirectEntry =
  process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('phase-02-indexes-and-ttl.ts');

if (isDirectEntry) {
  (async () => {
    await connectDatabase();
    const summary = await runPhase2IndexMigration();
    logger.info({ summary }, '✅ Phase 2 database index & TTL migration complete');
    await disconnectDatabase();
    process.exit(0);
  })().catch((err) => {
    logger.error({ err }, '❌ Phase 2 migration failed');
    process.exit(1);
  });
}
