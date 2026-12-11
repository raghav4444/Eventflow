import { Router, type RequestHandler, type Response } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { email, id, mediaUrl, phone } from '../../../shared/event.js';
import { db, HttpError, production } from '../http.js';

const tokenName = production ? '__Host-eventflow' : 'eventflow';
const maxAge = 7 * 24 * 60 * 60 * 1000;
const cookie = { httpOnly: true, secure: production, sameSite: 'lax' as const, path: '/' };
const password = z.string().min(10).refine(value => Buffer.byteLength(value) <= 72, 'Password is too long.');
const credentials = z.object({ email, password });
const signup = credentials.extend({
  name: z.string().trim().min(2).max(100),
  phone,
  logoUrl: mediaUrl.default(''),
  description: z.string().trim().max(1000).default(''),
});
const profile = { id: true, name: true, email: true, phone: true, logoUrl: true, description: true } as const;
let dummyHash: Promise<string> | undefined;

export function secret() {
  const value = process.env.JWT_SECRET;
  if (!value || Buffer.byteLength(value) < 32) throw new Error('JWT_SECRET must contain at least 32 bytes.');
  return value;
}

function session(response: Response, organizationId: string) {
  const token = jwt.sign({}, secret(), {
    algorithm: 'HS256', expiresIn: '7d', subject: organizationId, issuer: 'eventflow', audience: 'organizer',
  });
  response.cookie(tokenName, token, { ...cookie, maxAge });
}

export const requireOrganization: RequestHandler = async (request, response, next) => {
  const token = request.cookies[tokenName];
  if (typeof token !== 'string') throw new HttpError(401, 'Sign in to continue.');
  let organizationId: string;
  try {
    const claims = jwt.verify(token, secret(), { algorithms: ['HS256'], issuer: 'eventflow', audience: 'organizer' });
    organizationId = id.parse(typeof claims === 'object' ? claims.sub : undefined);
  } catch {
    throw new HttpError(401, 'Your session has expired. Sign in to continue.');
  }
  const organization = await db.organization.findFirst({ where: { id: organizationId, isActive: true }, select: profile });
  if (!organization) throw new HttpError(401, 'Sign in to continue.');
  response.locals.organization = organization;
  next();
};

export const auth = Router();
const limit = rateLimit({
  windowMs: 15 * 60_000, limit: 40, standardHeaders: 'draft-8', legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { error: { message: 'Too many attempts. Please try again shortly.' } },
});

auth.post('/register', limit, async (request, response) => {
  const { password: value, ...input } = signup.parse(request.body);
  const passwordHash = await bcrypt.hash(value, 12);
  const organization = await db.organization.create({ data: { ...input, passwordHash }, select: profile });
  session(response, organization.id);
  response.status(201).json({ data: organization });
});

auth.post('/login', limit, async (request, response) => {
  const { email: address, password: value } = credentials.parse(request.body);
  const organization = await db.organization.findUnique({ where: { email: address } });
  const hash = organization?.passwordHash ?? await (dummyHash ??= bcrypt.hash('eventflow-login-timing-placeholder', 12));
  if (!await bcrypt.compare(value, hash) || !organization?.isActive) throw new HttpError(401, 'Email or password is incorrect.');
  const { id, name, email, phone, logoUrl, description } = organization;
  session(response, id);
  response.json({ data: { id, name, email, phone, logoUrl, description } });
});

auth.post('/logout', (_request, response) => {
  response.clearCookie(tokenName, cookie).json({ data: null });
});

auth.get('/me', requireOrganization, (_request, response) => response.json({ data: response.locals.organization }));
