// v2.1.0 fix safety: classification by reversibility/blast radius, not
// confidence (Reddit r/buildinpublic feedback). --safe-only applies only
// reversible metadata; canonical/robots/sitemap stage for approval.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { classifyFix, fixSafetyLabel } from '../scripts/lib/fix-safety.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = args => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, args, { cwd: root });
  let out = '', err = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { err += d; });
  child.on('error', reject);
  child.on('close', code => resolve({ code, out, err }));
  child.stdin.end();
});
const exists = async p => { try { await access(p); return true; } catch { return false; } };
async function fixtureSite() {
  const dir = await mkdtemp(join(tmpdir(), 'mendserp-fix-'));
  await writeFile(join(dir, 'index.html'),
    '<html><head><title>Fixture</title><meta name="description" content="A fixture page for fix safety tests."></head><body><h1>Hi</h1></body></html>');
  return dir;
}

test('v2.1.0 classification: metadata safe, canonical/robots staged', () => {
  assert.equal(classifyFix('viewport').tier, 'safe');
  assert.equal(classifyFix('og-title').tier, 'safe');
  assert.equal(classifyFix('canonical').tier, 'staged');
  assert.equal(classifyFix('robots.txt').tier, 'staged');
  assert.equal(classifyFix('redirect').tier, 'staged');
  assert.equal(classifyFix('unknown-kind').tier, 'staged');
  assert.match(fixSafetyLabel('canonical'), /human approval required/);
  assert.match(fixSafetyLabel('canonical'), /practically not/);
});

test('v2.1.0 dry run labels safe vs staged and writes nothing', async () => {
  const dir = await fixtureSite();
  const r = await run(['scripts/fix.mjs', dir, '--base', 'https://example.com']);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /\[safe: reversible[^\]]*\] <meta name="viewport"/);
  assert.match(r.out, /\[staged — human approval required[^\]]*\] <link rel="canonical"/);
  assert.match(r.out, /\[staged[^\]]*\] Create robots\.txt/);
  assert.match(r.out, /--safe-only --write/);
  assert.equal(await exists(join(dir, 'robots.txt')), false);
  assert.doesNotMatch(await readFile(join(dir, 'index.html'), 'utf8'), /viewport/);
});

test('v2.1.0 --safe-only --write applies metadata, stages canonical + site files', async () => {
  const dir = await fixtureSite();
  const r = await run(['scripts/fix.mjs', dir, '--base', 'https://example.com', '--safe-only', '--write']);
  assert.equal(r.code, 0, r.err);
  const html = await readFile(join(dir, 'index.html'), 'utf8');
  assert.match(html, /name="viewport"/);
  assert.match(html, /property="og:title"/);
  assert.match(html, /<html lang="en">/);
  assert.doesNotMatch(html, /rel="canonical"/);
  assert.doesNotMatch(html, /property="og:url"/);
  assert.equal(await exists(join(dir, 'robots.txt')), false);
  assert.equal(await exists(join(dir, 'sitemap.xml')), false);
  assert.match(r.out, /\[staged\] fixes were NOT written/);
});

test('v2.1.0 full --write still applies staged fixes after approval', async () => {
  const dir = await fixtureSite();
  const r = await run(['scripts/fix.mjs', dir, '--base', 'https://example.com', '--write']);
  assert.equal(r.code, 0, r.err);
  const html = await readFile(join(dir, 'index.html'), 'utf8');
  assert.match(html, /rel="canonical" href="https:\/\/example\.com\/"/);
  assert.equal(await exists(join(dir, 'robots.txt')), true);
  assert.equal(await exists(join(dir, 'sitemap.xml')), true);
});
