// Built service worker: parses, precaches every built file bypassing the HTTP cache, supports the update button.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';

test('service worker precaches fresh copies and applies updates on request', () => {
  const sw = readFileSync('dist/sw.js', 'utf8');
  assert.doesNotThrow(() => new Function(sw));
  assert.match(sw, /cache:'reload'/, 'stale HTTP-cache copies must not enter a new version');
  assert.match(sw, /e\.data==='apply'\)self\.skipWaiting\(\)/);
  const files = JSON.parse(sw.match(/const FILES=(\[.*?\]);/)[1]);
  const walk = d => readdirSync(d).flatMap(f => statSync(`${d}/${f}`).isDirectory() ? walk(`${d}/${f}`) : [`${d}/${f}`]);
  for (const f of walk('dist').map(f => './' + f.slice(5)).filter(f => f !== './sw.js')) assert.ok(files.includes(f), `${f} precached`);
});
