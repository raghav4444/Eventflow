import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

const workspace = fileURLToPath(new URL('..', import.meta.url));
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, workspace, '');
  return {
    root: fileURLToPath(new URL('.', import.meta.url)),
    envDir: workspace,
    plugins: [react(), tailwind()],
    server: { strictPort: true, proxy: { '/api': `http://localhost:${env.PORT || 4000}` }, fs: { allow: [workspace] } },
  };
});
