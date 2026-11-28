import { resolve, dirname } from 'node:path';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf-8'));

const API_TARGET = process.env.MD_API_URL || 'http://127.0.0.1:3001';

export default async () => {
  const reactPath = existsSync(resolve(__dirname, 'node_modules/@vitejs/plugin-react'))
    ? '@vitejs/plugin-react'
    : resolve(__dirname, '.tools/node_modules/@vitejs/plugin-react/dist/index.mjs');
  const react = (await import(reactPath.startsWith('@') ? reactPath : `file:///${reactPath.replace(/\\/g, '/')}`)).default;

  return {
  root: resolve(__dirname, 'src/renderer'),
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version)
  },
  plugins: [react()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src/renderer/src'),
      '@brand': resolve(__dirname, 'docs'),
      '@shared': resolve(__dirname, 'src/shared')
    }
  },
  server: {
    port: 3000,
    host: '127.0.0.1',
    strictPort: true,
    fs: {
      allow: [__dirname, realpathSync(resolve(__dirname, 'node_modules'))]
    },
    proxy: {
      '/api': {
        target: API_TARGET,
        changeOrigin: true
      },
      '/ws': {
        target: API_TARGET.replace(/^http/, 'ws'),
        ws: true
      }
    }
  },
  build: {
    outDir: resolve(__dirname, 'dist/web'),
    emptyOutDir: true
  }
  };
};
