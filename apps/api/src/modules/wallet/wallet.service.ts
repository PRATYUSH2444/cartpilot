import mongoose, { ClientSession } from 'mongoose';
import { WalletModel, IWallet } from './wallet.model.js';
import {
  WalletTransactionModel,
  IWalletTransaction,
  WalletTransactionType,
} from './wallet-transaction.model.js';
import { WalletSettingsModel, IWalletSettings } from './wallet-settings.model.js';
import { WalletTopupIntentModel } from './wallet-topup-intent.model.js';
import { paymentGateway } from '../payments/razorpay.gateway.js';
import { realtimeService } from '../realtime/websocket.service.js';
import { notificationService } from '../notifications/notification.service.js';
import { getIstDayBounds } from '../orders/order.service.js';
import { withMongoTransaction } from '../../common/db/transaction.js';
import { logger } from '../../common/logging/logger.js';

const ALLOWED_WALLET_SETTINGS_KEYS = [
  'minTopupPaise',
  'maxTopupPaise',
  'maxBalancePaise',
  'dailyTopupLimitPaise',
  'quickAddChipsRupees',
  'welcomeBonusEnabled',
  'welcomeBonusAmountPaise',
  'cashbackEnabled',
  'cashbackPercentage',
  'cashbackMaxCapPaise',
  'cashbackMinOrderPaise',
  'topupEnabled',
] as const;

export class WalletService {
  private static readonly welcomeBonusInFlight = new Map<string, Promise<void>>();
  /**
   * Retrieves or initializes default settings
   */
  public static async getSettings(): Promise<IWalletSettings> {
    let settings = await WalletSettingsModel.findOne();
    if (!settings) {
      settings = await WalletSettingsModel.create({
        minTopupPaise: 100, // ₹1 (ultra-friendly min topup)
        maxTopupPaise: 1000000, // ₹10,000
        maxBalancePaise: 2000000, // ₹20,000
        dailyTopupLimitPaise: 5000000, // ₹50,000
        quickAddChipsRupees: [50, 100, 200, 500],
        welcomeBonusEnabled: true,
        welcomeBonusAmountPaise: 10000, // ₹100
        cashbackEnabled: true,
        cashbackPercentage: 5,
        cashbackMaxCapPaise: 10000,
        cashbackMinOrderPaise: 49900,
        topupEnabled: true,
        updatedBy: 'SYSTEM',
      });
    } else if (settings.minTopupPaise > 100) {
      // Auto-migrate legacy ₹100 limit down to ₹1 for optimal user experience
      settings.minTopupPaise = 100;
      settings.quickAddChipsRupees = [50, 100, 200, 500];
      await settings.save();
    }
    return settings;
  }

  /**
   * Updates admin wallet settings
   */
  public static async updateSettings(
    adminId: string,
    updates: Partial<IWalletSettings>
  ): Promise<IWalletSettings> {
    const settings = await this.getSettings();
    const record = settings as unknown as Record<string, unknown>;
    const input = updates as unknown as Record<string, unknown>;
    for (const key of ALLOWED_WALLET_SETTINGS_KEYS) {
      if (input[key] !== undefined) {
        record[key] = input[key];
      }
    }
    settings.updatedBy = adminId;
    await settings.save();
    return settings;
  }

  /**
   * Retrieves or creates a user's wallet. Automatically credits one-time welcome bonus if eligible.
   */
  public static async getOrCreateWallet(userId: string): Promise<{
    wallet: IWallet;
    settings: IWalletSettings;
    limits: {
      minTopupPaise: number;
      minTopupRupees: number;
      maxTopupPaise: number;
      maxTopupRupees: number;
      maxBalancePaise: number;
      maxBalanceRupees: number;
      quickAddChips: number[];
      quickAddChipsRupees: number[];
    };
  }> {
    const userObjId = new mongoose.Types.ObjectId(userId);
    const userKey = userObjId.toString();
    const settings = await this.getSettings();
    let wallet = await WalletModel.findOne({ userId: userObjId });
    let shouldAttemptWelcomeBonus = false;

    if (!wallet) {
      try {
        wallet = await WalletModel.create({
          userId: userObjId,
          balancePaise: 0,
          currency: 'INR',
          status: 'ACTIVE',
          version: 0,
        });
        shouldAttemptWelcomeBonus = true;
      } catch (err: unknown) {
        if ((err as { code?: number })?.code === 11000) {
          wallet = await WalletModel.findOne({ userId: userObjId });
          shouldAttemptWelcomeBonus = true;
        } else {
          throw err;
        }
      }
    }

    if (!wallet) {
      throw new Error('Failed to initialize wallet');
    }

    // Grant one-time Welcome Bonus ONLY on newly initialized wallets (race-safe in-process + DB)
    const existingFlight = this.welcomeBonusInFlight.get(userKey);
    if (existingFlight) {
      await existingFlight.catch(() => undefined);
      wallet = (await WalletModel.findById(wallet._id)) || wallet;
    } else if (
      shouldAttemptWelcomeBonus &&
      settings.welcomeBonusEnabled &&
      settings.welcomeBonusAmountPaise > 0
    ) {
      const flight = this.grantWelcomeBonus(wallet, settings).finally(() => {
        if (this.welcomeBonusInFlight.get(userKey) === flight) {
          this.welcomeBonusInFlight.delete(userKey);
        }
      });
      this.welcomeBonusInFlight.set(userKey, flight);
      try {
        await flight;
        wallet = (await WalletModel.findById(wallet._id)) || wallet;
      } catch (err: unknown) {
        logger.warn({ err, userId }, 'Welcome bonus skipped (already claimed or concurrent)');
      }
    }

    return {
      wallet,
      settings,
      limits: {
        minTopupPaise: settings.minTopupPaise,
        minTopupRupees: settings.minTopupPaise / 100,
        maxTopupPaise: settings.maxTopupPaise,
        maxTopupRupees: settings.maxTopupPaise / 100,
        maxBalancePaise: settings.maxBalancePaise,
        maxBalanceRupees: settings.maxBalancePaise / 100,
        quickAddChips: settings.quickAddChipsRupees,
        quickAddChipsRupees: settings.quickAddChipsRupees,
      },
    };
  }

  /**
   * One-time welcome bonus credit
   */
  private static async grantWelcomeBonus(
    wallet: IWallet,
    settings: IWalletSettings
  ): Promise<void> {
    const bonusPaise = settings.welcomeBonusAmountPaise;
    const idempotencyKey = `welcome_bonus_${wallet.userId.toString()}`;

    await withMongoTransaction(async (session) => {
      const sOpts = session ? { session } : {};
      const existing = await WalletTransactionModel.findOne(
        {
          userId: wallet.userId,
          type: 'PROMO_CREDIT',
          referenceId: 'WELCOME_BONUS',
          status: 'SUCCESS',
        },
        undefined,
        sOpts
      );
      if (existing) return;

      let txn: IWalletTransaction | undefined;
      try {
        const created = await WalletTransactionModel.create(
          [
            {
              walletId: wallet._id,
              userId: wallet.userId,
              type: 'PROMO_CREDIT',
              direction: 'CREDIT',
              amountPaise: bonusPaise,
              balanceAfterPaise: wallet.balancePaise + bonusPaise,
              status: 'SUCCESS',
              referenceType: 'PROMO',
              referenceId: 'WELCOME_BONUS',
              idempotencyKey,
              gateway: 'INTERNAL',
              description: 'Welcome Bonus Credited',
              createdBy: 'SYSTEM',
            },
          ],
          sOpts
        );
        txn = created[0];
      } catch (dupErr: unknown) {
        if ((dupErr as { code?: number })?.code === 11000) {
          return; // Lost race cleanly before crediting balance
        }
        throw dupErr;
      }

      const updatedWallet = await WalletModel.findOneAndUpdate(
        { _id: wallet._id },
        { $inc: { balancePaise: bonusPaise, version: 1 } },
        { returnDocument: 'after', ...sOpts }
      );
      if (txn && updatedWallet && txn.balanceAfterPaise !== updatedWallet.balancePaise) {
        await WalletTransactionModel.updateOne(
          { _id: txn._id },
          { $set: { balanceAfterPaise: updatedWallet.balancePaise } },
          sOpts
        );
        txn.balanceAfterPaise = updatedWallet.balancePaise;
      }
      if (updatedWallet && txn) {
        realtimeService.emitWalletUpdated(
          wallet.userId.toString(),
          updatedWallet.balancePaise,
          txn
        );
      }
    });
  }

  /**
   * Paginated ledger transactions
   */
  public static async getTransactions(
    userId: string,
    options: {
      limit?: number;
      cursor?: string;
      type?: string;
      direction?: string;
    }
  ): Promise<{
    transactions: IWalletTransaction[];
    hasMore: boolean;
    nextCursor: string | null;
  }> {
    const limit = Math.min(Math.max(Number(options.limit) || 20, 1), 100);
    const query: any = { userId: new mongoose.Types.ObjectId(userId) };

    if (options.cursor) {
      query._id = { $lt: new mongoose.Types.ObjectId(options.cursor) };
    }
    if (options.type) {
      query.type = options.type;
    }
    if (options.direction) {
      query.direction = options.direction;
    }

    const txns = await WalletTransactionModel.find(query)
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean();

    const hasMore = txns.length > limit;
    const resultList = hasMore ? txns.slice(0, limit) : txns;
    const lastItem = resultList.length > 0 ? resultList[resultList.length - 1] : undefined;
    const nextCursor = hasMore && lastItem ? lastItem._id.toString() : null;

    return {
      transactions: resultList as unknown as IWalletTransaction[],
      hasMore,
      nextCursor,
    };
  }

  /**
   * Create topup intent with gateway order
   */
  public static async createTopupIntent(
    userId: string,
    amountRupees: number,
    idempotencyKey: string
  ): Promise<{
    orderId: string;
    amountPaise: number;
    currency: string;
    keyId: string;
    isSimulated: boolean;
  }> {
    const amountPaise = Math.round(amountRupees * 100);
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      throw new Error('Invalid top-up amount');
    }

    const { wallet, settings } = await this.getOrCreateWallet(userId);

    if (!settings.topupEnabled) {
      throw new Error('Wallet top-up is temporarily disabled');
    }
    if (wallet.status !== 'ACTIVE') {
      throw new Error(`Wallet is ${wallet.status}. Top-up is not allowed.`);
    }
    if (amountPaise < settings.minTopupPaise) {
      throw new Error(`Minimum top-up is ₹${settings.minTopupPaise / 100}`);
    }
    if (amountPaise > settings.maxTopupPaise) {
      throw new Error(`Maximum top-up per transaction is ₹${settings.maxTopupPaise / 100}`);
    }
    if (wallet.balancePaise + amountPaise > settings.maxBalancePaise) {
      throw new Error(`Total wallet balance cannot exceed ₹${settings.maxBalancePaise / 100}`);
    }
    if (settings.dailyTopupLimitPaise && settings.dailyTopupLimitPaise > 0) {
      const { startUtc } = getIstDayBounds();
      const dailyAgg = await WalletTransactionModel.aggregate([
        {
          $match: {
            walletId: wallet._id,
            type: 'TOPUP',
            status: 'SUCCESS',
            createdAt: { $gte: startUtc },
          },
        },
        { $group: { _id: null, totalPaise: { $sum: '$amountPaise' } } },
      ]);
      const todayTopupPaise = dailyAgg[0]?.totalPaise || 0;
      if (todayTopupPaise + amountPaise > settings.dailyTopupLimitPaise) {
        throw new Error(`Daily top-up limit of ₹${settings.dailyTopupLimitPaise / 100} exceeded`);
      }
    }

    // Check for existing intent with same idempotency key
    const existingIntent = await WalletTopupIntentModel.findOne({
      userId: wallet.userId,
      idempotencyKey,
      status: 'CREATED',
    });
    if (existingIntent) {
      return {
        orderId: existingIntent.gatewayOrderId,
        amountPaise: existingIntent.amountPaise,
        currency: existingIntent.currency,
        keyId: process.env.RAZORPAY_KEY_ID || 'rzp_test_placeholder',
        isSimulated: !paymentGateway.isConfigured(),
      };
    }

    const receipt = `topup_${wallet._id.toString().substring(0, 8)}_${Date.now()}`;
    const gatewayOrder = await paymentGateway.createOrder(amountPaise, receipt, {
      userId,
      walletId: wallet._id.toString(),
    });

    const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes TTL
    await WalletTopupIntentModel.create({
      walletId: wallet._id,
      userId: wallet.userId,
      amountPaise,
      currency: 'INR',
      status: 'CREATED',
      gatewayOrderId: gatewayOrder.id,
      idempotencyKey,
      expiresAt,
    });

    return {
      orderId: gatewayOrder.id,
      amountPaise,
      currency: 'INR',
      keyId: process.env.RAZORPAY_KEY_ID || 'rzp_test_placeholder',
      isSimulated: !paymentGateway.isConfigured(),
    };
  }

  /**
   * Atomically claims a CREATED top-up intent and credits the wallet exactly once.
   */
  private static async creditIntentAtomically(
    userId: string,
    razorpayOrderId: string,
    razorpayPaymentId: string,
    verifiedAmountPaise?: number
  ): Promise<{
    success: boolean;
    newBalanceRupees: number;
    newBalancePaise: number;
    transactionId: string;
    wallet?: {
      id: string;
      balancePaise: number;
      balanceRupees: number;
      status: string;
    };
  }> {
    const userObjId = new mongoose.Types.ObjectId(userId);
    const settings = await this.getSettings();
    const now = new Date();

    const claimedIntent = await WalletTopupIntentModel.findOneAndUpdate(
      {
        userId: userObjId,
        gatewayOrderId: razorpayOrderId,
        status: 'CREATED',
        expiresAt: { $gt: now },
      },
      {
        $set: {
          status: 'PAID',
          gatewayPaymentId: razorpayPaymentId,
        },
      },
      { returnDocument: 'before' }
    );

    if (!claimedIntent) {
      const existingIntent = await WalletTopupIntentModel.findOne({
        userId: userObjId,
        gatewayOrderId: razorpayOrderId,
      });
      if (!existingIntent) {
        throw new Error('Top-up intent not found or expired');
      }
      if (existingIntent.status === 'CREATED' && existingIntent.expiresAt <= now) {
        await WalletTopupIntentModel.updateOne(
          { _id: existingIntent._id, status: 'CREATED' },
          { $set: { status: 'EXPIRED' } }
        );
        throw new Error('Top-up intent has expired');
      }
      if (existingIntent.status === 'PAID') {
        const existingTxn = await WalletTransactionModel.findOne({
          gatewayOrderId: razorpayOrderId,
          type: 'TOPUP',
          status: 'SUCCESS',
        });
        const currentWallet = await WalletModel.findById(existingIntent.walletId);
        return {
          success: true,
          newBalanceRupees: (currentWallet?.balancePaise || 0) / 100,
          newBalancePaise: currentWallet?.balancePaise || 0,
          transactionId: existingTxn?._id.toString() || '',
          wallet: currentWallet
            ? {
                id: currentWallet._id.toString(),
                balancePaise: currentWallet.balancePaise,
                balanceRupees: currentWallet.balancePaise / 100,
                status: currentWallet.status,
              }
            : undefined,
        };
      }
      throw new Error(`Top-up intent cannot be credited in status: ${existingIntent.status}`);
    }

    if (verifiedAmountPaise !== undefined && verifiedAmountPaise !== claimedIntent.amountPaise) {
      await WalletTopupIntentModel.updateOne(
        { _id: claimedIntent._id },
        { $set: { status: 'CREATED' }, $unset: { gatewayPaymentId: 1 } }
      );
      throw new Error('Top-up payment amount does not match intent amount');
    }

    const updatedWallet = await WalletModel.findOneAndUpdate(
      {
        _id: claimedIntent.walletId,
        status: 'ACTIVE',
        balancePaise: { $lte: Math.max(0, settings.maxBalancePaise - claimedIntent.amountPaise) },
      },
      { $inc: { balancePaise: claimedIntent.amountPaise, version: 1 } },
      { returnDocument: 'after' }
    );
    if (!updatedWallet) {
      await WalletTopupIntentModel.updateOne(
        { _id: claimedIntent._id },
        { $set: { status: 'CREATED' }, $unset: { gatewayPaymentId: 1 } }
      );
      const currentWallet = await WalletModel.findById(claimedIntent.walletId);
      if (!currentWallet) {
        throw new Error('Wallet not found');
      }
      if (currentWallet.status !== 'ACTIVE') {
        throw new Error(`Wallet is ${currentWallet.status}. Cannot accept top-up.`);
      }
      throw new Error(
        `Top-up would exceed maximum wallet balance of ₹${settings.maxBalancePaise / 100}`
      );
    }

    let txn: IWalletTransaction;
    try {
      txn = await WalletTransactionModel.create({
        walletId: updatedWallet._id,
        userId: updatedWallet.userId,
        type: 'TOPUP',
        direction: 'CREDIT',
        amountPaise: claimedIntent.amountPaise,
        balanceAfterPaise: updatedWallet.balancePaise,
        status: 'SUCCESS',
        referenceType: 'PAYMENT',
        referenceId: razorpayPaymentId,
        idempotencyKey: `topup_success_${claimedIntent._id.toString()}`,
        gateway: paymentGateway.isConfigured() ? 'RAZORPAY' : 'INTERNAL',
        gatewayOrderId: razorpayOrderId,
        gatewayPaymentId: razorpayPaymentId,
        description: `Wallet Top-Up via ${paymentGateway.isConfigured() ? 'Razorpay' : 'UPI/Gateway'}`,
        createdBy: userId,
      });
    } catch (txnErr) {
      await WalletModel.updateOne(
        { _id: updatedWallet._id },
        { $inc: { balancePaise: -claimedIntent.amountPaise, version: 1 } }
      );
      await WalletTopupIntentModel.updateOne(
        { _id: claimedIntent._id },
        { $set: { status: 'CREATED' }, $unset: { gatewayPaymentId: 1 } }
      );
      throw txnErr;
    }

    realtimeService.emitWalletUpdated(userId, updatedWallet.balancePaise, txn);

    return {
      success: true,
      newBalanceRupees: updatedWallet.balancePaise / 100,
      newBalancePaise: updatedWallet.balancePaise,
      transactionId: txn._id.toString(),
      wallet: {
        id: updatedWallet._id.toString(),
        balancePaise: updatedWallet.balancePaise,
        balanceRupees: updatedWallet.balancePaise / 100,
        status: updatedWallet.status,
      },
    };
  }

  /**
   * Verifies topup signature and credits wallet atomically
   */
  public static async verifyAndCreditTopup(
    userId: string,
    razorpayOrderId: string,
    razorpayPaymentId: string,
    razorpaySignature: string
  ): Promise<{
    success: boolean;
    newBalanceRupees: number;
    newBalancePaise: number;
    transactionId: string;
    wallet?: {
      id: string;
      balancePaise: number;
      balanceRupees: number;
      status: string;
    };
  }> {
    const isValid = paymentGateway.verifyPaymentSignature(
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature
    );
    if (!isValid) {
      throw new Error('Payment signature verification failed');
    }

    return this.creditIntentAtomically(userId, razorpayOrderId, razorpayPaymentId);
  }

  /**
   * Credits a top-up intent directly from a verified Razorpay webhook event.
   */
  public static async creditWebhookTopup(
    userId: string,
    razorpayOrderId: string,
    razorpayPaymentId: string,
    verifiedAmountPaise?: number
  ) {
    return this.creditIntentAtomically(
      userId,
      razorpayOrderId,
      razorpayPaymentId,
      verifiedAmountPaise
    );
  }

  /**
   * Atomic debit for order payment (supports optional mongoose transaction session)
   */
  public static async debitForOrder(
    userId: string,
    amountPaise: number,
    orderId: string,
    idempotencyKey: string,
    session?: ClientSession
  ): Promise<IWalletTransaction> {
    const existing = await WalletTransactionModel.findOne({ idempotencyKey }).session(
      session || null
    );
    if (existing) {
      return existing;
    }

    const { wallet } = await this.getOrCreateWallet(userId);
    if (wallet.status !== 'ACTIVE') {
      throw new Error(`Wallet is ${wallet.status}. Payment declined.`);
    }

    const userObjId = new mongoose.Types.ObjectId(userId);
    const debitedWallet = await WalletModel.findOneAndUpdate(
      {
        userId: userObjId,
        status: 'ACTIVE',
        balancePaise: { $gte: amountPaise },
      },
      { $inc: { balancePaise: -amountPaise, version: 1 } },
      { returnDocument: 'after', session }
    );

    if (!debitedWallet) {
      const latest = await WalletModel.findOne({ userId: userObjId }).session(session || null);
      if (latest && latest.status !== 'ACTIVE') {
        throw new Error(`Wallet is ${latest.status}. Payment declined.`);
      }
      const avail = latest?.balancePaise ?? wallet.balancePaise;
      throw new Error(
        `Insufficient wallet balance: available ₹${(avail / 100).toFixed(2)}, required ₹${(amountPaise / 100).toFixed(2)}`
      );
    }

    const newBalance = debitedWallet.balancePaise;
    let createdTxn: IWalletTransaction | null = null;
    try {
      const txn = await WalletTransactionModel.create(
        [
          {
            walletId: debitedWallet._id,
            userId: debitedWallet.userId,
            type: 'ORDER_PAYMENT',
            direction: 'DEBIT',
            amountPaise,
            balanceAfterPaise: newBalance,
            status: 'SUCCESS',
            referenceType: 'ORDER',
            referenceId: orderId,
            idempotencyKey,
            gateway: 'INTERNAL',
            description: `Paid for Order #${orderId.slice(-6).toUpperCase()}`,
            createdBy: userId,
          },
        ],
        { session }
      );
      createdTxn = txn && txn[0] ? txn[0] : null;
    } catch (err: any) {
      if (err?.code === 11000) {
        if (!session) {
          await WalletModel.findOneAndUpdate(
            { _id: debitedWallet._id },
            { $inc: { balancePaise: amountPaise, version: 1 } }
          );
        }
        const winner = await WalletTransactionModel.findOne({ idempotencyKey }).session(
          session || null
        );
        if (winner) return winner;
      }
      throw err;
    }

    if (!createdTxn) {
      throw new Error('Transaction creation failed');
    }
    realtimeService.emitWalletUpdated(userId, newBalance, createdTxn);
    return createdTxn;
  }

  /**
   * Refund to wallet for cancelled/failed order or return (deterministic idempotency + atomic credit)
   */
  public static async refundToWallet(
    userId: string,
    amountPaise: number,
    orderId: string,
    reason: string = 'Order Cancellation Refund',
    customIdempotencyKey?: string
  ): Promise<IWalletTransaction> {
    const idempotencyKey = customIdempotencyKey || `refund_${orderId}_${amountPaise}`;
    const existing = await WalletTransactionModel.findOne({ idempotencyKey });
    if (existing) {
      return existing;
    }

    const { wallet } = await this.getOrCreateWallet(userId);
    const updatedWallet = await WalletModel.findOneAndUpdate(
      { _id: wallet._id },
      { $inc: { balancePaise: amountPaise, version: 1 } },
      { returnDocument: 'after' }
    );
    if (!updatedWallet) {
      throw new Error('Wallet not found');
    }

    const newBalance = updatedWallet.balancePaise;
    let txn: IWalletTransaction;
    try {
      txn = await WalletTransactionModel.create({
        walletId: updatedWallet._id,
        userId: updatedWallet.userId,
        type: 'REFUND',
        direction: 'CREDIT',
        amountPaise,
        balanceAfterPaise: newBalance,
        status: 'SUCCESS',
        referenceType: 'ORDER',
        referenceId: orderId,
        idempotencyKey,
        gateway: 'INTERNAL',
        description: `Refund for Order #${orderId.slice(-6).toUpperCase()}: ${reason}`,
        createdBy: 'SYSTEM',
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        await WalletModel.findOneAndUpdate(
          { _id: updatedWallet._id },
          { $inc: { balancePaise: -amountPaise, version: 1 } }
        );
        const winner = await WalletTransactionModel.findOne({ idempotencyKey });
        if (winner) return winner;
      }
      throw err;
    }

    realtimeService.emitWalletUpdated(userId, newBalance, txn);

    // Asynchronously dispatch refund confirmation notification & email
    void (async () => {
      try {
        const { UserModel } = await import('../users/user.model.js');
        const user = await UserModel.findById(userId);
        const cleanEmail = user?.email && !user.email.endsWith('.local') ? user.email : undefined;

        const shortOrderNumber = orderId.slice(-6).toUpperCase();
        await notificationService.dispatchRefundCompleted({
          orderNumber: shortOrderNumber,
          userId,
          email: cleanEmail,
          refundRupees: amountPaise / 100,
        });
      } catch (err) {
        logger.warn({ err, userId, orderId }, 'Refund notification dispatch skipped');
      }
    })();

    return txn;
  }

  /**
   * Post-delivery cashback reward
   */
  public static async evaluateAndCreditCashback(
    userId: string,
    orderTotalPaise: number,
    orderId: string
  ): Promise<IWalletTransaction | null> {
    const settings = await this.getSettings();
    if (!settings.cashbackEnabled || orderTotalPaise < settings.cashbackMinOrderPaise) {
      return null;
    }

    const rawCashback = Math.round(orderTotalPaise * (settings.cashbackPercentage / 100));
    const finalCashbackPaise = Math.min(rawCashback, settings.cashbackMaxCapPaise);

    if (finalCashbackPaise <= 0) return null;

    const idempotencyKey = `cashback_${orderId}`;
    const existing = await WalletTransactionModel.findOne({ idempotencyKey });
    if (existing) return existing;

    const { wallet } = await this.getOrCreateWallet(userId);
    const updatedWallet = await WalletModel.findOneAndUpdate(
      { _id: wallet._id },
      { $inc: { balancePaise: finalCashbackPaise, version: 1 } },
      { returnDocument: 'after' }
    );
    if (!updatedWallet) return null;

    const newBalance = updatedWallet.balancePaise;
    let txn: IWalletTransaction;
    try {
      txn = await WalletTransactionModel.create({
        walletId: updatedWallet._id,
        userId: updatedWallet.userId,
        type: 'CASHBACK',
        direction: 'CREDIT',
        amountPaise: finalCashbackPaise,
        balanceAfterPaise: newBalance,
        status: 'SUCCESS',
        referenceType: 'ORDER',
        referenceId: orderId,
        idempotencyKey,
        gateway: 'INTERNAL',
        description: `Cashback Rewarded for Order #${orderId.slice(-6).toUpperCase()}`,
        createdBy: 'SYSTEM',
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        await WalletModel.findOneAndUpdate(
          { _id: updatedWallet._id },
          { $inc: { balancePaise: -finalCashbackPaise, version: 1 } }
        );
        return WalletTransactionModel.findOne({ idempotencyKey });
      }
      throw err;
    }

    realtimeService.emitWalletUpdated(userId, newBalance, txn);
    return txn;
  }

  /**
   * Reverses previously credited cashback for an order when refunded or returned post-delivery.
   */
  public static async reverseCashbackForOrder(
    orderId: string,
    reason?: string
  ): Promise<IWalletTransaction | null> {
    const cashbackTxn = await WalletTransactionModel.findOne({
      idempotencyKey: `cashback_${orderId}`,
      status: 'SUCCESS',
    }).lean();
    if (!cashbackTxn || cashbackTxn.amountPaise <= 0) {
      return null;
    }

    const revKey = `cashback_rev_${orderId}`;
    const existingRev = await WalletTransactionModel.findOne({ idempotencyKey: revKey });
    if (existingRev) return existingRev;

    const { wallet } = await this.getOrCreateWallet(cashbackTxn.userId.toString());
    const debitPaise = Math.min(wallet.balancePaise, cashbackTxn.amountPaise);
    if (debitPaise <= 0) return null;

    const updatedWallet = await WalletModel.findOneAndUpdate(
      { _id: wallet._id, balancePaise: { $gte: debitPaise } },
      { $inc: { balancePaise: -debitPaise, version: 1 } },
      { returnDocument: 'after' }
    );
    if (!updatedWallet) return null;

    const newBalance = updatedWallet.balancePaise;
    let txn: IWalletTransaction;
    try {
      txn = await WalletTransactionModel.create({
        walletId: updatedWallet._id,
        userId: updatedWallet.userId,
        type: 'ADMIN_DEBIT',
        direction: 'DEBIT',
        amountPaise: debitPaise,
        balanceAfterPaise: newBalance,
        status: 'SUCCESS',
        referenceType: 'ORDER',
        referenceId: orderId,
        idempotencyKey: revKey,
        gateway: 'INTERNAL',
        description: reason || `Cashback Reversed for Order #${orderId.slice(-6).toUpperCase()}`,
        createdBy: 'SYSTEM',
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        await WalletModel.findOneAndUpdate(
          { _id: updatedWallet._id },
          { $inc: { balancePaise: debitPaise, version: 1 } }
        );
        return WalletTransactionModel.findOne({ idempotencyKey: revKey });
      }
      throw err;
    }

    realtimeService.emitWalletUpdated(cashbackTxn.userId.toString(), newBalance, txn);
    return txn;
  }

  /**
   * Admin manual adjustment with mandatory reason
   */
  public static async adminAdjust(
    adminId: string,
    targetUserId: string,
    amountPaise: number,
    direction: 'CREDIT' | 'DEBIT',
    reason: string
  ): Promise<IWalletTransaction> {
    if (!reason || reason.trim().length < 5) {
      throw new Error('A detailed reason (min 5 characters) is mandatory for admin adjustments');
    }

    const { wallet } = await this.getOrCreateWallet(targetUserId);
    const deltaPaise = direction === 'CREDIT' ? amountPaise : -amountPaise;
    const filter: Record<string, unknown> = { _id: wallet._id };
    if (direction === 'DEBIT') {
      filter.balancePaise = { $gte: amountPaise };
    }

    const updatedWallet = await WalletModel.findOneAndUpdate(
      filter,
      { $inc: { balancePaise: deltaPaise, version: 1 } },
      { returnDocument: 'after' }
    );
    if (!updatedWallet) {
      const current = await WalletModel.findById(wallet._id);
      const avail = current?.balancePaise ?? wallet.balancePaise;
      throw new Error(
        `Cannot debit ₹${(amountPaise / 100).toFixed(2)}: user only has ₹${(avail / 100).toFixed(2)}`
      );
    }

    const newBalance = updatedWallet.balancePaise;
    const txnType: WalletTransactionType = direction === 'CREDIT' ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT';
    const idempotencyKey = `admin_${direction}_${targetUserId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const txn = await WalletTransactionModel.create({
      walletId: updatedWallet._id,
      userId: updatedWallet.userId,
      type: txnType,
      direction,
      amountPaise,
      balanceAfterPaise: newBalance,
      status: 'SUCCESS',
      referenceType: 'ADMIN',
      idempotencyKey,
      gateway: 'INTERNAL',
      description: `Admin Adjustment (${direction}): ${reason.trim()}`,
      createdBy: adminId,
    });

    realtimeService.emitWalletUpdated(targetUserId, newBalance, txn);
    return txn;
  }

  /**
   * Admin freeze / unfreeze
   */
  public static async adminToggleFreeze(
    _adminId: string,
    targetUserId: string,
    freeze: boolean,
    reason: string
  ): Promise<IWallet> {
    const { wallet } = await this.getOrCreateWallet(targetUserId);
    wallet.status = freeze ? 'FROZEN' : 'ACTIVE';
    wallet.freezeReason = freeze ? reason : null;
    await wallet.save();

    realtimeService.emitToUser(targetUserId, 'wallet:status', {
      status: wallet.status,
      reason: wallet.freezeReason,
    });

    return wallet;
  }

  /**
   * Admin System Aggregated Metrics
   */
  public static async getSystemMetrics(): Promise<{
    totalLiabilityRupees: number;
    activeWalletsCount: number;
    todayTopupsRupees: number;
    todayRefundsRupees: number;
    todayCashbackRupees: number;
  }> {
    const totalResult = await WalletModel.aggregate([
      { $match: { status: 'ACTIVE' } },
      { $group: { _id: null, total: { $sum: '$balancePaise' }, count: { $sum: 1 } } },
    ]);

    const { startUtc } = getIstDayBounds();

    const todayTxns = await WalletTransactionModel.aggregate([
      { $match: { createdAt: { $gte: startUtc }, status: 'SUCCESS' } },
      { $group: { _id: '$type', total: { $sum: '$amountPaise' } } },
    ]);

    let todayTopups = 0;
    let todayRefunds = 0;
    let todayCashback = 0;

    todayTxns.forEach((t) => {
      if (t._id === 'TOPUP') todayTopups = t.total / 100;
      if (t._id === 'REFUND') todayRefunds = t.total / 100;
      if (t._id === 'CASHBACK') todayCashback = t.total / 100;
    });

    return {
      totalLiabilityRupees: (totalResult[0]?.total || 0) / 100,
      activeWalletsCount: totalResult[0]?.count || 0,
      todayTopupsRupees: todayTopups,
      todayRefundsRupees: todayRefunds,
      todayCashbackRupees: todayCashback,
    };
  }

  /**
   * Audit ledger reconciliation: asserts balancePaise === SUM(credits - debits)
   */
  public static async reconcileWallet(userId: string): Promise<{
    isBalanced: boolean;
    walletBalancePaise: number;
    ledgerBalancePaise: number;
    discrepancyPaise: number;
  }> {
    const userObjId = new mongoose.Types.ObjectId(userId);
    const wallet = await WalletModel.findOne({ userId: userObjId });
    if (!wallet) {
      return {
        isBalanced: true,
        walletBalancePaise: 0,
        ledgerBalancePaise: 0,
        discrepancyPaise: 0,
      };
    }

    const ledgerSum = await WalletTransactionModel.aggregate([
      { $match: { userId: userObjId, status: 'SUCCESS' } },
      {
        $group: {
          _id: null,
          totalCredits: {
            $sum: { $cond: [{ $eq: ['$direction', 'CREDIT'] }, '$amountPaise', 0] },
          },
          totalDebits: {
            $sum: { $cond: [{ $eq: ['$direction', 'DEBIT'] }, '$amountPaise', 0] },
          },
        },
      },
    ]);

    const credits = ledgerSum[0]?.totalCredits || 0;
    const debits = ledgerSum[0]?.totalDebits || 0;
    const ledgerBalance = credits - debits;
    const discrepancy = wallet.balancePaise - ledgerBalance;

    return {
      isBalanced: discrepancy === 0,
      walletBalancePaise: wallet.balancePaise,
      ledgerBalancePaise: ledgerBalance,
      discrepancyPaise: discrepancy,
    };
  }
}
