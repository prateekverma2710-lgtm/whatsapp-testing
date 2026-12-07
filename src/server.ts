import { createApp } from './app';
import { env } from './config/env';
import { redisService } from './services/redis';
import { logger } from './utils/logger';

async function startServer(): Promise<void> {
  const app = createApp();

  try {
    await redisService.connect();
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : err },
      'Initial Redis connection failed; server will still start and retry on demand'
    );
  }

  const server = app.listen(env.PORT, () => {
    logger.info(
      {
        port: env.PORT,
        env: env.NODE_ENV,
        graphApiVersion: env.META_GRAPH_API_VERSION,
      },
      'WhatsApp Cloud API Testing Platform listening'
    );
  });

  let isShuttingDown = false;

  const shutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.info({ signal }, 'Graceful shutdown initiated');

    server.close(async () => {
      try {
        await redisService.disconnect();
        logger.info('Shutdown complete');
        process.exit(0);
      } catch (err) {
        logger.error(
          { err: err instanceof Error ? err.message : err },
          'Error during shutdown'
        );
        process.exit(1);
      }
    });

    setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void startServer();
