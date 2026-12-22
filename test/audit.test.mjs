import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cp, mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadTarget, auditHtml, renderReport } from '../scripts/lib/seo.mjs';
const run=promisify(execFile); const root=new URL('..',import.meta.url).pathname;

test('good site scores 100',async()=>{
  const d=await loadTarget(join(root,'test/fixtures/good-site'));
  assert.equal(auditHtml(d.html,d).score,100);
});
test('bad site scores low with top fixes',async()=>{
  const d=await loadTarget(join(root,'test/fixtures/bad-site'));
  const r=auditHtml(d.html,d); assert.ok(r.score<40,r.score);
  assert.ok(r.topFixes.some(c=>c.id==='meta-description'));
  assert.match(renderReport(r,'bad'),/Top fixes/);
});
test('fix dry-run writes nothing, --write improves score and is idempotent',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'ranklume-'));
  await cp(join(root,'test/fixtures/bad-site'),dir,{recursive:true});
  const before=await readFile(join(dir,'index.html'),'utf8');
  const dry=await run('node',[join(root,'scripts/fix.mjs'),dir,'--base','https://example.com']);
  assert.match(dry.stdout,/Dry run/); assert.equal(await readFile(join(dir,'index.html'),'utf8'),before);
  await assert.rejects(stat(join(dir,'robots.txt')));
  const scoreBefore=auditHtml(before,{}).score;
  await run('node',[join(root,'scripts/fix.mjs'),dir,'--base','https://example.com','--write']);
  for(const f of ['robots.txt','sitemap.xml','llms.txt'])await stat(join(dir,f));
  const d=await loadTarget(dir); const after=auditHtml(d.html,d);
  assert.ok(after.score>scoreBefore,`${scoreBefore} -> ${after.score}`);
  assert.match(d.html,/rel="canonical"/); assert.match(d.html,/og:title/);
  const again=await run('node',[join(root,'scripts/fix.mjs'),dir,'--base','https://example.com','--write']);
  assert.doesNotMatch(again.stdout,/Create robots/);
});
test('audit CLI json',async()=>{
  const {stdout}=await run('node',[join(root,'scripts/audit.mjs'),join(root,'test/fixtures/good-site'),'--json']);
  assert.equal(JSON.parse(stdout).score,100);
});
