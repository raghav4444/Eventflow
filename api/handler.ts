import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/src/app.js';
import { secret } from '../server/src/modules/auth.js';

secret();
const app = createApp();

export default function handler(request: IncomingMessage, response: ServerResponse) {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const route = url.searchParams.get('__eventflow_route');
  url.searchParams.delete('__eventflow_route');

  // The Vercel rewrite supplies the source path when it resolves to this function.
  if (!url.pathname.startsWith('/api/v1/') && route) {
    url.pathname = `/api/v1/${route}`;
  }
  request.url = url.pathname + url.search;
  app(request, response);
}
