import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { clientUrl, errors, HttpError, protectWrites } from './http';
import { auth, requireOrganization } from './modules/auth';
import { dashboard, events } from './modules/events';
import { media } from './modules/media';
import { participants, publicRoutes } from './modules/registrations';

export function createApp() {
  const app = express();
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));
  app.disable('x-powered-by');
  app.use(helmet(), cors({ origin: clientUrl, credentials: true }), cookieParser());
  app.use('/api/v1', (_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/v1', protectWrites, express.json({ limit: '768kb' }));
  app.get('/api/v1/health', (_request, response) => response.json({ data: { status: 'ok' } }));
  app.use('/api/v1/auth', auth);
  app.use('/api/v1/public', publicRoutes);
  app.use('/api/v1/dashboard', requireOrganization, dashboard);
  app.use('/api/v1/events', requireOrganization, events, participants);
  app.use('/api/v1/media', requireOrganization, media);
  app.use((_request, _response, next) => next(new HttpError(404, 'Endpoint not found.')));
  app.use(errors);
  return app;
}
