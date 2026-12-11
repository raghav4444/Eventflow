import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { clientOrigins, errors, HttpError, production, protectWrites } from './http.js';
import { auth, requireOrganization } from './modules/auth.js';
import { dashboard, events } from './modules/events.js';
import { media, publicMedia } from './modules/media.js';
import { participants, publicRoutes } from './modules/registrations.js';

export function createApp() {
  const app = express();
  const proxyHops = process.env.TRUST_PROXY ?? (process.env.VERCEL === '1' ? '1' : undefined);
  if (proxyHops) app.set('trust proxy', Number(proxyHops));
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: { directives: { imgSrc: ["'self'", 'https:', 'data:'] } } }), cors({ origin: clientOrigins, credentials: true }), cookieParser());
  app.use('/api/v1', (_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/v1', protectWrites, express.json({ limit: '768kb' }));
  app.get('/api/v1/health', (_request, response) => response.json({ data: { status: 'ok' } }));
  app.use('/api/v1/auth', auth);
  app.use('/api/v1/public/media', publicMedia);
  app.use('/api/v1/public', publicRoutes);
  app.use('/api/v1/dashboard', requireOrganization, dashboard);
  app.use('/api/v1/events', requireOrganization, events, participants);
  app.use('/api/v1/media', requireOrganization, media);
  app.use('/api', (_request, _response, next) => next(new HttpError(404, 'Endpoint not found.')));
  const frontend = fileURLToPath(new URL('../../client/dist/', import.meta.url));
  const index = fileURLToPath(new URL('../../client/dist/index.html', import.meta.url));
  if (production && existsSync(index)) {
    app.use(express.static(frontend, { index: false }));
    app.get('/{*path}', (request, response, next) => {
      if (!request.accepts('html')) return next();
      response.set('Cache-Control', 'no-cache').sendFile(index);
    });
  }
  app.use((_request, _response, next) => next(new HttpError(404, 'Endpoint not found.')));
  app.use(errors);
  return app;
}
