import { defineConfig } from '@playwright/test';

export const clientOrigin = 'http://localhost:5273';
export const apiOrigin = 'http://localhost:5298';

export default defineConfig({
  testDir: './tests/e2e/playwright',
  outputDir: './test-results/playwright',
  workers: 1,
  use: {
    baseURL: clientOrigin,
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --port 5273',
    url: clientOrigin,
    env: { VITE_API_URL: apiOrigin + '/api' },
  },
});
