import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';

export class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

const MONGO_CONNECTIVITY_ERRORS = new Set([
  'MongoNetworkError',
  'MongoNetworkTimeoutError',
  'MongoNotConnectedError',
  'MongoServerSelectionError',
  'MongoTopologyClosedError',
]);

function isMongoConnectivityError(err: unknown): boolean {
  let current = err;
  while (current instanceof Error) {
    if (MONGO_CONNECTIVITY_ERRORS.has(current.name)) return true;
    current = (current as Error & { cause?: unknown }).cause;
  }
  return false;
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      details: err.errors.map((e) => `${e.path.join('.')}: ${e.message}`),
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Audio file exceeds the 15 MB size limit'
        : `Upload error: ${err.message}`;
    res.status(400).json({ error: message });
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  if (isMongoConnectivityError(err)) {
    console.warn('MongoDB Atlas connection was interrupted while handling a request.');
    res.status(503).json({ error: 'Database temporarily unavailable. Please retry.' });
    return;
  }

  console.error('Unhandled API Error:', err);
  res.status(500).json({ error: 'Internal server error' });
}
