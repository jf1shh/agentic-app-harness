import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: process.env.NODE_ENV === 'production' ? '/agentic-app-harness/' : '/',
  build: {
    rollupOptions: {
      input: ['index.html', 'break-it/index.html'],
    },
  },
  server: {
    port: 3009,
  },
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    exclude: ['e2e/**'],
  },
});
