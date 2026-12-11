import { createApp } from './app.js';
import { production } from './http.js';
import { secret } from './modules/auth.js';

secret();
if (production && !process.env.CLIENT_URL?.startsWith('https://')) {
  throw new Error('Set CLIENT_URL to the public HTTPS origin in production.');
}
const port = Number(process.env.PORT ?? 4000);
createApp().listen(port, process.env.HOST || (production ? '0.0.0.0' : '127.0.0.1'), () => {
  console.log(`EventFlow API listening on port ${port}`);
});
