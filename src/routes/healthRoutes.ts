import { Router, type NextFunction, type Request, type Response } from 'express';
import { env } from '../config/env';
import { metaGraphApi } from '../services/metaGraphApi';
import { redisService } from '../services/redis';

const router = Router();

router.get('/', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    data: {
      status: 'ok',
      service: 'whatsapp-cloud-testing-platform',
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    },
  });
});

router.get('/redis', async (_req: Request, res: Response) => {
  const result = await redisService.ping();
  const statusCode = result.connected ? 200 : 503;

  res.status(statusCode).json({
    success: result.connected,
    data: result,
  });
});

router.get('/meta', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const info = await metaGraphApi.checkHealth();
    res.status(200).json({
      success: true,
      data: {
        connected: true,
        graphApiVersion: env.META_GRAPH_API_VERSION,
        phoneNumber: info,
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
