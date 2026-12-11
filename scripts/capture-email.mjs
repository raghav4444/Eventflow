import { createServer } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import console from 'node:console';

const directory = resolve(process.argv[2] || '');
const port = Number(process.argv[3] || 8026);
if (!process.argv[2] || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('Usage: node scripts/capture-email.mjs <private inbox directory> [port]');
}
await mkdir(directory, { recursive: true, mode: 0o700 });
createServer(async (request, response) => {
  if (request.method !== 'POST' || request.url !== '/emails') {
    response.writeHead(404).end();
    return;
  }
  const id = request.headers['idempotency-key'];
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) {
    response.writeHead(400).end();
    return;
  }
  let body = '';
  try {
    for await (const chunk of request.setEncoding('utf8')) {
      body += chunk;
      if (body.length > 16000) {
        response.writeHead(413).end();
        return;
      }
    }
    const message = JSON.parse(body);
    if (!Array.isArray(message.to) || !message.to.length ||
      message.to.some(address => typeof address !== 'string' || !/@[a-z0-9.-]+\.test$/i.test(address))) {
      response.writeHead(422).end();
      return;
    }
    await writeFile(resolve(directory, `${id}.json`), JSON.stringify(message, null, 2), { mode: 0o600 });
    response.writeHead(201).end();
  } catch {
    response.writeHead(400).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`Local email capture listening on port ${port}`));
