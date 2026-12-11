import { Prisma, PrismaClient } from '@prisma/client';
import type { RequestHandler } from 'express';
import { ZodError } from 'zod';

export const db = new PrismaClient();
const vercelOrigin = (hostname?: string) => hostname ? `https://${hostname}` : undefined;
export const clientUrl = (process.env.CLIENT_URL || vercelOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL) || 'http://localhost:5173').replace(/\/$/, '');
export const clientOrigins = [
  clientUrl,
  vercelOrigin(process.env.VERCEL_URL),
  vercelOrigin(process.env.VERCEL_BRANCH_URL),
].filter((origin): origin is string => Boolean(origin));
export const production = process.env.NODE_ENV === 'production';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const errors: import('express').ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) { next(error); return; }
  if (error instanceof HttpError) {
    response.status(error.status).json({ error: { message: error.message } });
  } else if (error instanceof ZodError) {
    response.status(422).json({ error: { message: error.issues[0]?.message ?? 'Please check your input.', issues: error.issues } });
  } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    response.status(409).json({ error: { message: 'A record with these details already exists.' } });
  } else if (error instanceof Error && ('status' in error || 'code' in error) &&
    (('status' in error && [400, 413, 415].includes(Number(error.status))) || ('code' in error && error.code === 'LIMIT_FILE_SIZE'))) {
    const tooLarge = ('status' in error && error.status === 413) || ('code' in error && error.code === 'LIMIT_FILE_SIZE');
    response.status(tooLarge ? 413 : 400).json({ error: { message: tooLarge ? 'The uploaded content is too large.' : 'Invalid request.' } });
  } else {
    console.error('Request failed', error instanceof Error ? error.name : 'Unknown error');
    response.status(500).json({ error: { message: 'Something went wrong. Please try again.' } });
  }
};

export const protectWrites: RequestHandler = (request, _response, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return next();
  const origin = request.get('origin');
  if ((origin && !clientOrigins.includes(origin)) || request.get('x-eventflow') !== '1') {
    return next(new HttpError(403, 'Request origin could not be verified.'));
  }
  next();
};
