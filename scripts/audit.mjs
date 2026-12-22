#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import { loadTarget, auditHtml, renderReport } from './lib/seo.mjs';
const args=process.argv.slice(2); const target=args.find(a=>!a.startsWith('--'));
if(!target){console.error('Usage: node scripts/audit.mjs <url|file|dir> [--json] [--out report.md]');process.exit(2);}
const data=await loadTarget(target); const result=auditHtml(data.html,data);
if(args.includes('--json'))console.log(JSON.stringify({target,score:result.score,checks:result.checks,topFixes:result.topFixes},null,2));
else{const report=renderReport(result,target);const i=args.indexOf('--out');if(i>-1){await writeFile(args[i+1],report);console.log(`Score ${result.score}/100 — report written to ${args[i+1]}`);}else console.log(report);}
