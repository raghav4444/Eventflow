import { createApp } from './app';
import { secret } from './modules/auth';

secret();
const port = Number(process.env.PORT ?? 4000);
createApp().listen(port, process.env.HOST || '127.0.0.1', () => {
  console.log(`EventFlow API listening on port ${port}`);
});
