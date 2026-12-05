// Runs each renderer page in Playwright Chromium/WebKit at a phone-like landscape viewport and prints frame stats.
// Desktop emulation: headless GPU/CPU differ from phones. Use for relative comparison only.
import { chromium, webkit } from '../../node_modules/@playwright/test/index.mjs';
import { spawn } from 'node:child_process';
const server = spawn('python3', ['-m', 'http.server', '8790', '--bind', '127.0.0.1', '--directory', 'dist'], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 500));
const pages = ['canvas', 'phaser3', 'phaser4'], seconds = +(process.env.SECONDS ?? 8);
const rows = [];
try {
  for (const [bname, type, throttle] of [['chromium', chromium, 1], ['chromium 4x CPU', chromium, 4], ['webkit', webkit, 1]]) {
    const browser = await type.launch();
    for (const p of pages) {
      const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(String(e)));
      if (throttle > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: throttle });
      await page.goto(`http://localhost:8790/${p}.html`);
      await page.waitForTimeout(seconds * 1000);
      const r = await page.evaluate(() => ({ label: window.benchLabel, renderer: window.benchRenderer?.(), ...window.benchResult() }));
      rows.push({ browser: bname, ...r, errors: errors.length });
      await ctx.close();
    }
    await browser.close();
  }
} finally { server.kill(); }
console.table(rows);
