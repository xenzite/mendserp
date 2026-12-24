#!/usr/bin/env node
// mendserp phase-b <command> — Phase B local tools (v2.2)
//   vault-save audit.json [--dir mendserp-vault] | vault-list [--dir d]
//   snapshot audit.json [--out snap.json] | diff before.json after.json
//   share-card before.json after.json [--format svg|html] [--out card.svg]
//   watch watchlist.json [--allow-private]   (JSON array of {url, sslWarnDays?, robotsHash?})
//   tasks audit.json [--out tasks.json]       (premium model, local/ungated)
//   portal audit.json [--brand X] [--client Y] [--out portal.html]  (premium model)
//   monthly snap1.json snap2.json ...         (premium model)
import { readFile, writeFile } from 'node:fs/promises';
import { saveToVault, listVault, snapshotSite, diffSnapshots, renderShareCard,
  checkWatchlist, createTaskBoard, renderClientPortalHtml, monthlyComparison } from './lib/phase-b.mjs';

const args = process.argv.slice(2);
const cmd = args[0];
const flag = n => { const i = args.indexOf(n); return i > -1 ? args[i + 1] : null; };
const files = args.slice(1).filter((a, i, arr) => !a.startsWith('--') && !['--dir', '--out', '--format', '--brand', '--client'].includes(arr[i - 1]));
const load = async f => JSON.parse(await readFile(f, 'utf8'));
const out = async (content, fallback) => {
  const f = flag('--out');
  if (f) { await writeFile(f, content); console.error(`Written to ${f}`); }
  else console.log(content ?? fallback);
};
try {
  if (cmd === 'vault-save') console.log(await saveToVault(flag('--dir') || 'mendserp-vault', await load(files[0])));
  else if (cmd === 'vault-list') console.log(JSON.stringify(await listVault(flag('--dir') || 'mendserp-vault'), null, 2));
  else if (cmd === 'snapshot') await out(JSON.stringify(snapshotSite(await load(files[0])), null, 2));
  else if (cmd === 'diff') console.log(JSON.stringify(diffSnapshots(snapshotSite(await load(files[0])), snapshotSite(await load(files[1]))), null, 2));
  else if (cmd === 'share-card') await out(renderShareCard(await load(files[0]), await load(files[1]), { format: flag('--format') || 'svg' }));
  else if (cmd === 'watch') {
    const entries = await load(files[0]);
    const r = await checkWatchlist(Array.isArray(entries) ? entries : entries.entries || [],
      { allowPrivate: args.includes('--allow-private') });
    console.log(JSON.stringify(r, null, 2));
    if (r.alertCount) process.exitCode = 1;
  }
  else if (cmd === 'tasks') { const a = await load(files[0]); await out(JSON.stringify(createTaskBoard(a.issues || []), null, 2)); }
  else if (cmd === 'portal') { const a = await load(files[0]);
    await out(renderClientPortalHtml({ brand: flag('--brand') || 'Your Agency', client: flag('--client') || 'Client',
      result: a, tasks: createTaskBoard(a.issues || []).tasks })); }
  else if (cmd === 'monthly') {
    const snaps = [];
    for (const f of files) { const j = await load(f); snaps.push(j.kind === 'mendserp-snapshot' ? j : snapshotSite(j)); }
    console.log(JSON.stringify(monthlyComparison(snaps), null, 2));
  }
  else { console.error('Usage: mendserp phase-b vault-save|vault-list|snapshot|diff|share-card|watch|tasks|portal|monthly …'); process.exit(2); }
} catch (e) { console.error(`mendserp phase-b: ${e.message}`); process.exit(1); }
