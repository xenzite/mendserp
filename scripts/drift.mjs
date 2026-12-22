#!/usr/bin/env node
// Compare a saved baseline audit JSON with a newer one: what got fixed, what regressed.
import { readFile } from 'node:fs/promises';
import { compareReports, renderDrift } from './lib/seo.mjs';
const [beforePath,afterPath]=process.argv.slice(2).filter(a=>!a.startsWith('--'));
if(!beforePath||!afterPath){console.error('Usage: node scripts/drift.mjs baseline.json current.json [--json]\nCreate them with: node scripts/audit.mjs <target> --json > baseline.json');process.exit(2);}
const d=compareReports(JSON.parse(await readFile(beforePath,'utf8')),JSON.parse(await readFile(afterPath,'utf8')));
console.log(process.argv.includes('--json')?JSON.stringify(d,null,2):renderDrift(d));
if(d.regressed.length)process.exitCode=1;
