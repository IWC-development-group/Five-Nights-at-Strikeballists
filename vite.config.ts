import { defineConfig } from 'vite';

// Базовая конфигурация сборки. `base: './'` нужен для последующей упаковки
// в Electron/Tauri (относительные пути к ассетам).
export default defineConfig({
  base: './',
  server: {
    port: 5173,
    open: false,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 0,
    sourcemap: true,
  },
});
