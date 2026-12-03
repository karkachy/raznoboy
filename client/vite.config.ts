import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Клиент работает на своём порту 5173, сервер API — на 5198 (адрес задан в src/api.ts).
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: mode === 'apps' ? { 'import.meta.env.VITE_API_URL': '"/api"' } : undefined,
  server: { port: 5173, strictPort: true },
  preview: { port: 5173, strictPort: true },
  test: {
    include: ['src/tests/**/*.test.{js,jsx}'],
    coverage: {
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/tests/**', '**/*.d.ts'],
      reporter: ['text', 'html', 'json'],
    },
  },
}));
