import { createApp } from './app';
import { env } from './config/env';
import { redisService } from './services/redis';
import { startSessionSweeper, stopSessionSweeper } from './services/sessionManager';
import { formatErrorForLog, logger } from './utils/logger';

async function startServer(): Promise<void> {
  const app = createApp();

  try {
    await redisService.connect();
  } catch (err) {
    logger.warn(
      {
        event: 'app.redis_startup_warning',
        error: formatErrorForLog(err),
      },
      'Initial Redis connection failed; server will still start and retry on demand'
    );
  }

  const server = app.listen(env.PORT, () => {
    startSessionSweeper();
    logger.info(
      {
        event: 'app.startup',
        port: env.PORT,
        env: env.NODE_ENV,
        graphApiVersion: env.META_GRAPH_API_VERSION,
        webhookPath: '/webhook',
        sessionIdleTimeoutSeconds: env.SESSION_IDLE_TIMEOUT_SECONDS,
      },
      'PayYantra WhatsApp Cloud Testing Platform started'
    );
  });

  let isShuttingDown = false;

  const shutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.info({ event: 'app.shutdown_initiated', signal }, 'Graceful shutdown initiated');
    stopSessionSweeper();

    server.close(async () => {
      try {
        await redisService.disconnect();
        logger.info({ event: 'app.shutdown_completed', signal }, 'Graceful shutdown complete');
        process.exit(0);
      } catch (err) {
        logger.error(
          {
            event: 'app.shutdown_error',
            signal,
            error: formatErrorForLog(err),
          },
          'Error during shutdown'
        );
        process.exit(1);
      }
    });

    setTimeout(() => {
      logger.error(
        { event: 'app.shutdown_timeout', signal, timeoutMs: 10_000 },
        'Forced shutdown after timeout'
      );
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void startServer();
