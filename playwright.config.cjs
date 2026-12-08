const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './test/browser',
  timeout: 45000,
  workers: 1,
  reporter: 'list',
  use: {
    browserName: 'chromium',
    channel: process.env.ENTERPRISEOS_BROWSER_CHANNEL || undefined,
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
