import crypto from 'crypto';
import { createApp } from './app.js';
import { env } from './config/env.config.js';
import { logger } from './common/logging/logger.js';
import { connectDatabase, disconnectDatabase } from './database/connection.js';
import { acquireDistributedLock, releaseDistributedLock } from './common/db/distributed-lock.js';
import { InventoryService } from './modules/inventory/inventory.service.js';
import { realtimeService } from './modules/realtime/websocket.service.js';

async function bootstrap(): Promise<void> {
  const app = createApp();

  // Attempt database connection
  try {
    await connectDatabase();
    const { ProductModel } = await import('./modules/catalog/product.model.js');
    const productCount = await ProductModel.countDocuments();
    const { runSeed, ensureOperationalBootstrap } = await import('./database/seed.js');
    if (!env.isProduction) {
      logger.info({ productCount }, '🌱 Non-production boot: ensuring seed data...');
      await runSeed(false);
    }

    // Ensure operational bootstrap (in non-prod creates dev accounts; in prod only backfills tokens and verifies admin exists)
    await ensureOperationalBootstrap();

    // Addendum 4: Execute startup check & migration for legacy mandates
    const { MandateService } = await import('./modules/mandates/mandate.service.js');
    await MandateService.migrateLegacyMandates();

    // Load persisted Admin runtime integration keys (Email carriers, LLM keys)
    const { SystemService } = await import('./modules/system/system.service.js');
    await SystemService.loadPersistedConfig();

    // Verify configured LLM models exist against provider APIs (fail closed in production)
    const { verifyLlmModelsOnBoot } = await import('./integrations/llm/model-verifier.js');
    await verifyLlmModelsOnBoot(env.isProduction);
  } catch (error) {
    if (env.isProduction) {
      logger.fatal({ err: error }, 'Fatal startup failure in production environment');
      throw error;
    }
    logger.warn(
      { error },
      'Continuing startup without active database connection (will show NOT_READY in /ready)'
    );
  }

  const instanceId = process.env.RENDER_INSTANCE_ID || crypto.randomUUID();
  const sweeperLockKey = 'inventory_reservation_sweeper';

  // Start background reservation sweeper (coordinated across replicas via distributed lease lock)
  const sweeperInterval = setInterval(async () => {
    try {
      const leaseTtlMs = Math.max(10000, env.RESERVATION_SWEEPER_INTERVAL_MS - 1000);
      const acquired = await acquireDistributedLock(sweeperLockKey, instanceId, leaseTtlMs);
      if (!acquired) return;
      await InventoryService.sweepExpiredReservations();
    } catch (err) {
      logger.error({ err }, 'Error during background inventory sweeper run');
    }
  }, env.RESERVATION_SWEEPER_INTERVAL_MS);
  sweeperInterval.unref();

  const server = app.listen(env.PORT, () => {
    logger.info(
      {
        port: env.PORT,
        nodeEnv: env.NODE_ENV,
        healthEndpoint: `http://localhost:${env.PORT}/api/v1/health`,
        sweeperIntervalMs: env.RESERVATION_SWEEPER_INTERVAL_MS,
      },
      '🚀 CartPilot API Server started successfully'
    );
  });

  // Initialize Real-time WebSocket Gateway for live wallet & order events
  realtimeService.initialize(server);

  // Graceful shutdown handling
  async function shutdown(signal: string): Promise<void> {
    logger.info({ signal }, 'Received shutdown signal, terminating server gracefully...');
    clearInterval(sweeperInterval);
    realtimeService.shutdown();
    const { closeAllAuditStreams } = await import('./modules/audit/audit.controller.js').catch(
      () => ({
        closeAllAuditStreams: () => {},
      })
    );
    closeAllAuditStreams();

    server.close(async () => {
      logger.info('HTTP server closed');
      try {
        await releaseDistributedLock(sweeperLockKey, instanceId).catch(() => {});
        await disconnectDatabase();
      } catch (err) {
        logger.error({ err }, 'Error during database disconnection');
      }
      process.exit(0);
    });

    // Force exit if graceful shutdown hangs
    setTimeout(() => {
      logger.error('Forced shutdown due to timeout');
      process.exit(1);
    }, 10000).unref();
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((error) => {
  logger.fatal({ error }, 'Failed to start application server');
  process.exit(1);
});
