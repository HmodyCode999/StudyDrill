import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const nm = path.resolve(__dirname, 'node_modules');

export default defineConfig({
  plugins: [react()],
  server: {
    fs: {
      allow: [repoRoot],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@lan': path.resolve(repoRoot, 'lan'),
      '@testing-library/react': path.resolve(nm, '@testing-library/react'),
      '@testing-library/jest-dom/vitest': path.resolve(
        nm,
        '@testing-library/jest-dom/vitest.js'
      ),
      'react/jsx-dev-runtime': path.resolve(nm, 'react/jsx-dev-runtime.js'),
      'react/jsx-runtime': path.resolve(nm, 'react/jsx-runtime.js'),
      react: path.resolve(nm, 'react'),
      'react-dom': path.resolve(nm, 'react-dom'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    dir: repoRoot,
    include: [
      'tests/frontend/**/*.test.{ts,tsx}',
      'frontend/src/**/*.test.{ts,tsx}',
    ],
    setupFiles: [path.resolve(__dirname, 'src/test/setup.ts')],
  },
});
