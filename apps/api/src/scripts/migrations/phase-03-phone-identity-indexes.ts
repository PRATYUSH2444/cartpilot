import { connectDatabase, disconnectDatabase } from '../../database/connection.js';
import { logger } from '../../common/logging/logger.js';
import { UserModel } from '../../modules/users/user.model.js';
import { AddressModel } from '../../modules/users/address.model.js';
import { CartModel } from '../../modules/cart/cart.model.js';
import { AreaWaitlistModel } from '../../modules/location/models.js';
import { tryNormalizeIndianPhone } from '@cartpilot/shared/phone';

/**
 * Idempotent Phase 1 phone-identity index migration:
 * 1. Drops legacy unconditional `email_1` / `phone_1` indexes if present without partialFilterExpression
 *    or if `phone_1` is not scoped to `role: 'CUSTOMER'`.
 * 2. Unsets empty-string `email` / `phone` fields.
 * 3. Safely migrates UserSchema, AddressSchema, CartSchema, and AreaWaitlistSchema indexes.
 */
export async function runPhoneIdentityIndexMigration(): Promise<{
  droppedLegacyEmailIndex: boolean;
  droppedLegacyPhoneIndex: boolean;
  unsetEmptyFieldsCount: number;
}> {
  let droppedLegacyEmailIndex = false;
  let droppedLegacyPhoneIndex = false;

  // Ensure Mongoose background autoIndex has settled before inspecting/dropping/syncing indexes
  await Promise.all([
    UserModel.init(),
    AddressModel.init(),
    CartModel.init(),
    AreaWaitlistModel.init(),
  ]);

  try {
    const existingIndexes = await UserModel.collection.indexes();
    for (const idx of existingIndexes) {
      if (!idx.name || idx.name === '_id_') continue;

      if (
        idx.key &&
        idx.key.email === 1 &&
        Object.keys(idx.key).length === 1 &&
        (!idx.partialFilterExpression || !idx.unique)
      ) {
        await UserModel.collection.dropIndex(idx.name);
        droppedLegacyEmailIndex = true;
      }

      if (
        idx.key &&
        idx.key.phone === 1 &&
        Object.keys(idx.key).length === 1 &&
        (!idx.partialFilterExpression || idx.partialFilterExpression.role !== 'CUSTOMER')
      ) {
        await UserModel.collection.dropIndex(idx.name);
        droppedLegacyPhoneIndex = true;
      }
    }
  } catch (err: any) {
    if (err?.codeName !== 'NamespaceNotFound' && err?.code !== 26) {
      throw err;
    }
  }

  const [emptyPhoneRes, emptyEmailRes] = await Promise.all([
    UserModel.updateMany({ phone: '' }, { $unset: { phone: 1 } }),
    UserModel.updateMany({ email: '' }, { $unset: { email: 1 } }),
  ]);

  let unsetEmptyFieldsCount =
    (emptyPhoneRes.modifiedCount || 0) + (emptyEmailRes.modifiedCount || 0);

  // Clean synthetic emails on shoppers that already have a real phone
  const syntheticUsers = await UserModel.find({
    role: 'CUSTOMER',
    email: { $exists: true, $type: 'string' },
    phone: { $exists: true, $type: 'string', $gt: '' },
  })
    .select('_id email phone')
    .lean();

  for (const u of syntheticUsers) {
    const updates: Record<string, unknown> = {};
    const unsets: Record<string, unknown> = {};
    if (u.email?.toLowerCase().trim().endsWith('.local')) {
      unsets.email = 1;
      updates.isEmailVerified = false;
    }
    const normalizedPhone = tryNormalizeIndianPhone(u.phone);
    if (normalizedPhone && normalizedPhone !== u.phone) {
      const collision = await UserModel.exists({
        role: 'CUSTOMER',
        phone: normalizedPhone,
        _id: { $ne: u._id },
      });
      if (!collision) {
        updates.phone = normalizedPhone;
      }
    }
    if (Object.keys(updates).length > 0 || Object.keys(unsets).length > 0) {
      await UserModel.updateOne(
        { _id: u._id },
        {
          ...(Object.keys(updates).length > 0 ? { $set: updates } : {}),
          ...(Object.keys(unsets).length > 0 ? { $unset: unsets } : {}),
        }
      );
      unsetEmptyFieldsCount += 1;
    }
  }

  // 0. Guard: refuse to sync unique phone/email indexes if duplicate customer phones or emails exist
  const allCustomers = await UserModel.find({ role: 'CUSTOMER' }).select('_id phone email').lean();

  const phoneOwners = new Map<string, string[]>();
  const emailOwners = new Map<string, string[]>();
  for (const c of allCustomers) {
    if (typeof c.phone === 'string' && c.phone.trim()) {
      const key = tryNormalizeIndianPhone(c.phone) || c.phone.trim();
      const arr = phoneOwners.get(key) || [];
      arr.push(c._id.toString());
      phoneOwners.set(key, arr);
    }
    if (typeof c.email === 'string' && c.email.trim()) {
      const key = c.email.trim().toLowerCase();
      const arr = emailOwners.get(key) || [];
      arr.push(c._id.toString());
      emailOwners.set(key, arr);
    }
  }

  const duplicatePhones = Array.from(phoneOwners.entries())
    .filter(([, ids]) => ids.length > 1)
    .map(([phone, ids]) => `${phone} (${ids.length} accounts: ${ids.join(', ')})`);

  const duplicateEmails = Array.from(emailOwners.entries())
    .filter(([, ids]) => ids.length > 1)
    .map(([email, ids]) => `${email} (${ids.length} accounts: ${ids.join(', ')})`);

  if (duplicatePhones.length > 0 || duplicateEmails.length > 0) {
    logger.error(
      { duplicatePhones, duplicateEmails },
      '❌ Duplicate customer identifiers detected; run reset:customers before migrate:phone-identity.'
    );
    throw new Error(
      `Duplicate customer accounts found (phones: [${duplicatePhones.join('; ')}], emails: [${duplicateEmails.join('; ')}]). Resolve or reset duplicates before migrating indexes.`
    );
  }

  await Promise.all([
    UserModel.syncIndexes(),
    AddressModel.syncIndexes(),
    CartModel.syncIndexes(),
    AreaWaitlistModel.syncIndexes(),
  ]);

  return {
    droppedLegacyEmailIndex,
    droppedLegacyPhoneIndex,
    unsetEmptyFieldsCount,
  };
}

const isDirectExecution =
  process.argv[1] &&
  (process.argv[1].endsWith('phase-03-phone-identity-indexes.ts') ||
    process.argv[1].endsWith('phase-03-phone-identity-indexes.js'));

if (isDirectExecution) {
  connectDatabase()
    .then(async () => {
      const summary = await runPhoneIdentityIndexMigration();
      logger.info({ summary }, '✅ Phone-identity database index migration complete');
      await disconnectDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error({ err }, '❌ Phone-identity database index migration failed');
      await disconnectDatabase().catch(() => undefined);
      process.exit(1);
    });
}
