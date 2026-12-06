import { defineConfig } from 'vite';

// base は GitHub Pages のサブパス配信でも動くよう相対パスにする
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  server: { host: true },
});
