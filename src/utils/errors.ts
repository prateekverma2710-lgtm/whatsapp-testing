export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly isOperational: boolean;

  constructor(
    message: string,
    statusCode = 500,
    code = 'INTERNAL_ERROR',
    details?: unknown,
    isOperational = true
  ) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = isOperational;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, 400, 'VALIDATION_ERROR', details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized') {
    super(message, 401, 'UNAUTHORIZED');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden', details?: unknown) {
    super(message, 403, 'FORBIDDEN', details);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'NOT_FOUND');
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Rate limit exceeded', details?: unknown) {
    super(message, 429, 'RATE_LIMIT_EXCEEDED', details);
  }
}

export interface MetaApiErrorDetails {
  httpStatus?: number;
  metaErrorCode?: number;
  metaErrorSubcode?: number;
  fbtraceId?: string;
  type?: string;
  isTransient?: boolean;
  errorUserTitle?: string;
  errorUserMsg?: string;
  retryAfterSeconds?: number;
  errorData?: unknown;
}

export class MetaApiError extends AppError {
  public readonly metaErrorCode?: number;
  public readonly metaErrorSubcode?: number;
  public readonly fbtraceId?: string;
  public readonly isTransient?: boolean;

  constructor(
    message: string,
    statusCode = 502,
    details?: MetaApiErrorDetails
  ) {
    const code = statusCode === 429 ? 'META_RATE_LIMIT' : 'META_API_ERROR';
    super(message, statusCode, code, details);
    this.metaErrorCode = details?.metaErrorCode;
    this.metaErrorSubcode = details?.metaErrorSubcode;
    this.fbtraceId = details?.fbtraceId;
    this.isTransient = details?.isTransient;
  }
}
