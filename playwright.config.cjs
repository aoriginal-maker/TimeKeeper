const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './e2e',
  workers: 1,
  timeout: 35000,
  snapshotPathTemplate: '{testDir}/snapshots/{arg}{ext}',
  reporter: 'line',
  expect: { toHaveScreenshot: { animations: 'disabled', scale: 'css' } },
});
