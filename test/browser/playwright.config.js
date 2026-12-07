import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.js',
  timeout: 90_000,
  workers: 2,
  reporter: 'line',
  use: {
    baseURL: 'http://127.0.0.1:5163/',
    hasTouch: true,
    isMobile: true,
    viewport: { width: 412, height: 783 },
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', channel: process.env.CHROME_CHANNEL } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: {
    command: 'python3 -m http.server 5163 --bind 127.0.0.1 --directory ../..',
    url: 'http://127.0.0.1:5163/',
    reuseExistingServer: false,
  },
});
