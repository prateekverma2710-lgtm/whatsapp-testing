import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError, MetaApiError } from '../utils/errors';
import { formatErrorForLog, logger, sanitizeUrlForLog } from '../utils/logger';

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found`,
    },
  });
}

export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request payload',
        details: err.flatten(),
      },
    });
    return;
  }

  if (err instanceof AppError) {
    if (!(err instanceof MetaApiError) && (!err.isOperational || err.statusCode >= 500)) {
      logger.error(
        {
          event: 'api.operational_error',
          requestId: req.id,
          method: req.method,
          path: sanitizeUrlForLog(req.path),
          error: formatErrorForLog(err),
        },
        `API operational error (${err.code})`
      );
    }

    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
    return;
  }

  // Handle malformed JSON from express.json()
  if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
      },
    });
    return;
  }

  logger.error(
    {
      event: 'api.unhandled_error',
      requestId: req.id,
      method: req.method,
      path: sanitizeUrlForLog(req.path),
      error: formatErrorForLog(err),
      ...(err.stack ? { stack: err.stack } : {}),
    },
    'Unhandled server error'
  );

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected internal error occurred',
    },
  });
}
