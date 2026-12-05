// E2E: run `npm run test:e2e` (builds dist first). Emulation only — not a substitute for real iOS Safari / Android Chrome.
import { defineConfig, devices } from '@playwright/test';

const PORT = 8770;
// Landscape presets use the visible area left by the browser toolbars, i.e. what the game actually gets.
const layoutDevices = ['iPhone SE landscape', 'iPhone 14 landscape', 'iPhone 14 Pro Max landscape', 'Galaxy S9+ landscape', 'Pixel 7 landscape'];

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}/`, trace: 'retain-on-failure' },
  webServer: { command: `python3 -m http.server ${PORT} --bind 127.0.0.1 --directory dist`, url: `http://localhost:${PORT}/`, reuseExistingServer: false },
  projects: [
    { name: 'chromium', testIgnore: /layout/, use: { ...devices['Pixel 7 landscape'] } },
    { name: 'webkit', testIgnore: /layout/, use: { ...devices['iPhone 14 landscape'] } },
    ...layoutDevices.map(d => ({ name: `layout: ${d}`, testMatch: /layout/, use: { ...devices[d] } })),
  ],
});
