// Mendserp MCP server core (v1.1) — Model Context Protocol over stdio,
// zero dependencies. Any MCP client (Claude Code, Codex, Cursor, VS Code,
// Windsurf, Gemini CLI, …) can call Mendserp as tools instead of shelling
// out and parsing Markdown:
//
//   audit     audit a URL, file or site folder (config-aware) -> clean JSON
//   fix-plan  dry-run fix plan for a folder/file — NEVER writes via MCP
//   drift     compare two audit JSONs (paths or inline objects)
//   crawl     link-following BFS crawl of a live site (SSRF guard on)
//   intel     link graph + content + image + framework fix-plan summary
//
// Transport: newline-delimited JSON-RPC 2.0 on stdin/stdout (the MCP stdio
// transport). Logs, if any, go to stderr only — stdout is protocol-only.
// Safety: fix-plan is dry-run by design; applying fixes stays a human-
// approved CLI step (`node scripts/fix.mjs … --write`). Remote fetches keep
// the SSRF guard; allowPrivate exists only for your own local dev server.
import { readFile, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { auditHtml, auditSite, loadTarget, cleanJsonReport, compareReports } from './seo.mjs';
import { crawlSite } from './crawl.mjs';
import { loadConfig, configDirForTarget } from './config.mjs';
import { buildLinkGraph, analyzeContent, analyzeImages, frameworkFixPlan, combineIntel } from './intel.mjs';
import { analyzeKeywordSuggestions } from './keywords.mjs';
import { analyzeAllSuite, analyzeFunctionRegistry } from './suite.mjs';
import { loadPages, detectForDir, FRAMEWORKS } from './load-pages.mjs';
import { MENDSERP_VERSION } from './workflow.mjs';
import { autoAudit } from './auto.mjs';

export const MCP_PROTOCOL_VERSION = '2024-11-05';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const str = (description) => ({ type: 'string', description });
const bool = (description) => ({ type: 'boolean', description });
const int = (description, min, max) => ({ type: 'integer', description, minimum: min, maximum: max });

export const MCP_TOOLS = [
  {
    name: 'auto',
    description: 'URL-only zero-input audit (v2): give only a URL; Mendserp auto-discovers robots/sitemap/llms/manifest/security.txt, crawls, runs technical/content/GEO/performance/a11y/security analyzers, generates fix files, and lists excluded import/BYOK checks. No files or API keys needed.',
    inputSchema: { type:'object', additionalProperties:false, required:['url'],
      properties:{ url:str('Site URL, e.g. https://example.com'),
        maxPages:int('Crawl page cap (default 50)',1,100000),
        maxDepth:int('Link depth cap (default 3)',0,50),
        lang:{type:'string',enum:['en','bn','es','hi','pt','fr','de'],description:'Report language (default en)'},
        render:{type:'string',enum:['auto','never'],description:'Rendered-vs-served diff when Chrome exists (default auto)'},
        timeoutMs:int('Per-request timeout ms (default 30000)',100,120000),
        configPath:str('Explicit mendserp.config.json path'),
        allowPrivate:bool('Allow localhost/private URLs — ONLY for your own local dev server') } },
  },
  {
    name: 'audit',
    description: 'Audit a URL, HTML file or site folder for SEO issues. Returns the clean Mendserp JSON (score, per-page checks with proof, top fixes). Honours mendserp.config.json (ignore/suppress/weights/custom checks) next to the target or at configPath.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['target'],
      properties: {
        target: str('URL (https://…), local HTML file, or site folder path'),
        base: str('Production base URL for local targets, e.g. https://example.com'),
        crawl: bool('For URL targets: follow internal links (BFS crawl) instead of one page'),
        maxPages: int('Crawl page cap (default 100)', 1, 100000),
        configPath: str('Explicit mendserp.config.json path (default: auto-discover)'),
        allowPrivate: bool('Allow localhost/private URLs — ONLY for your own local dev server'),
      },
    },
  },
  {
    name: 'fix-plan',
    description: 'Dry-run fix plan for a local file/folder: exact tags/files Mendserp would add, plus MANUAL items it will not invent. Never writes anything; applying fixes is a human-approved CLI step (fix.mjs --write).',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['target'],
      properties: {
        target: str('Local HTML file or site folder path'),
        base: str('Production base URL, e.g. https://example.com'),
        framework: { type: 'string', enum: FRAMEWORKS, description: 'Framework fix plan to include (default: auto-detect when given)' },
      },
    },
  },
  {
    name: 'drift',
    description: 'Compare two Mendserp audit JSON results (baseline vs current): fixed, regressed and still-failing checks per page with before/after observed values. Pass file paths or inline JSON objects.',
    inputSchema: {
      type: 'object', additionalProperties: false,
      properties: {
        baselinePath: str('Path to the older audit JSON (from audit --ci or --json)'),
        currentPath: str('Path to the newer audit JSON'),
        baseline: { type: 'object', description: 'Older audit result object (alternative to baselinePath)' },
        current: { type: 'object', description: 'Newer audit result object (alternative to currentPath)' },
      },
    },
  },
  {
    name: 'crawl',
    description: 'Link-following BFS crawl of a live site: sitemap seed + internal links, status/redirect/X-Robots-Tag/canonical-chain/orphan evidence, deep sitemap/robots/schema validation, site score. Robots.txt respected; SSRF guard on.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['url'],
      properties: {
        url: str('Start URL, e.g. https://example.com'),
        maxPages: int('Page cap (default 100)', 1, 100000),
        maxDepth: int('Link depth cap (default 5)', 0, 50),
        concurrency: int('Pages fetched at once (default 4)', 1, 32),
        configPath: str('Explicit mendserp.config.json path (default: auto-discover in cwd)'),
        allowPrivate: bool('Allow localhost/private URLs — ONLY for your own local dev server'),
      },
    },
  },
  {
    name: 'intel',
    description: 'Graph+Fix intelligence for a local site folder: internal-link graph (orphans, depth, anchor quality), content analysis, image depth, content+keyword suggestions (evidence from the site itself, no invented search volume), and a framework-aware fix plan. Score is unchanged — this is evidence.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['target'],
      properties: {
        target: str('Local site folder (or one HTML file)'),
        base: str('Production base URL, e.g. https://example.com'),
        framework: { type: 'string', enum: FRAMEWORKS, description: 'Force framework (default auto-detect)' },
        mode: { type: 'string', enum: ['all', 'graph', 'content', 'images', 'keywords', 'fix-plan', 'suite', 'functions'], description: 'Which analysis to run (default all)' },
      },
    },
  },
];

class ToolError extends Error {}
const needString = (args, key) => {
  if (typeof args?.[key] !== 'string' || !args[key].trim())
    throw new ToolError(`"${key}" is required and must be a non-empty string`);
  return args[key].trim();
};
const optInt = (args, key, def, min, max) => {
  if (args?.[key] == null) return def;
  const n = Number(args[key]);
  if (!Number.isInteger(n) || n < min || n > max)
    throw new ToolError(`"${key}" must be an integer from ${min} to ${max}`);
  return n;
};

async function configFor(target, args) {
  const { config, path } = await loadConfig({
    explicit: args.configPath || null,
    targetDir: target ? await configDirForTarget(target) : null,
  });
  return { config, configPath: path };
}

async function runAudit(args) {
  const target = needString(args, 'target');
  const base = args.base || null;
  const { config, configPath } = await configFor(target, args);
  const isUrl = /^https?:\/\//.test(target);
  let result;
  if (isUrl && args.crawl) {
    result = await crawlSite(target, {
      maxPages: optInt(args, 'maxPages', 100, 1, 100000),
      allowPrivate: !!args.allowPrivate, config,
    });
  } else if (!isUrl && (await stat(target)).isDirectory()) {
    result = await auditSite(target, { base, config });
  } else {
    const data = await loadTarget(target, { allowPrivate: !!args.allowPrivate });
    result = auditHtml(data.html, {
      ...data, url: data.url || (base ? base.replace(/\/$/, '') + '/' : null),
      target, base, fixTarget: data.dir || null, config,
    });
  }
  const clean = cleanJsonReport(result, target);
  return { ...clean, topFixes: result.topFixes, ...(configPath ? { configPath } : {}),
    ...(result.ignoredPages?.length ? { ignoredPages: result.ignoredPages } : {}) };
}

function runFixPlan(args) {
  const target = needString(args, 'target');
  if (/^https?:\/\//.test(target)) throw new ToolError('fix-plan needs a local file or folder, not a URL');
  if (args.write) throw new ToolError('fix-plan is dry-run only over MCP; apply with: node scripts/fix.mjs <target> --write (after human approval)');
  const cli = [join(ROOT, 'scripts', 'fix.mjs'), target];
  if (args.base) cli.push('--base', String(args.base));
  if (args.framework) {
    if (!FRAMEWORKS.includes(args.framework)) throw new ToolError(`framework must be one of ${FRAMEWORKS.join(', ')}`);
    cli.push('--framework', args.framework);
  }
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, cli, { cwd: ROOT });
    let out = '', err = '';
    const timer = setTimeout(() => { child.kill(); reject(new ToolError('fix-plan timed out after 60s')); }, 60000);
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('error', e => { clearTimeout(timer); reject(new ToolError(e.message)); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) reject(new ToolError((err || out || `fix.mjs exited ${code}`).trim()));
      else resolvePromise({ target, dryRun: true, plan: out.trim(), notes: err.trim() || null,
        applyCommand: `node scripts/fix.mjs ${target}${args.base ? ` --base ${args.base}` : ''} --write` });
    });
  });
}

async function runDrift(args) {
  const read = async (obj, path, label) => {
    if (obj && typeof obj === 'object') return obj;
    if (typeof path === 'string' && path.trim()) {
      try { return JSON.parse(await readFile(path.trim(), 'utf8')); }
      catch (e) { throw new ToolError(`cannot read ${label} JSON at ${path} (${e.message})`); }
    }
    throw new ToolError(`drift needs ${label} or ${label}Path`);
  };
  const before = await read(args.baseline, args.baselinePath, 'baseline');
  const after = await read(args.current, args.currentPath, 'current');
  if (typeof before.score !== 'number' || typeof after.score !== 'number')
    throw new ToolError('both drift inputs must be Mendserp audit JSON with a numeric "score"');
  return compareReports(before, after);
}

async function runCrawl(args) {
  const url = needString(args, 'url');
  if (!/^https?:\/\//.test(url)) throw new ToolError('"url" must start with http:// or https://');
  const { config, configPath } = await configFor(null, args);
  const result = await crawlSite(url, {
    maxPages: optInt(args, 'maxPages', 100, 1, 100000),
    maxDepth: optInt(args, 'maxDepth', 5, 0, 50),
    concurrency: optInt(args, 'concurrency', 4, 1, 32),
    allowPrivate: !!args.allowPrivate, config,
  });
  return { ...cleanJsonReport(result, url), topFixes: result.topFixes, ...(configPath ? { configPath } : {}) };
}

async function runIntel(args) {
  const target = needString(args, 'target');
  if (/^https?:\/\//.test(target)) throw new ToolError('intel needs a local site folder (it reads your files); crawl a live site with the crawl tool');
  const base = args.base ? String(args.base).replace(/\/$/, '') : null;
  const mode = args.mode || 'all';
  if (!['all', 'graph', 'content', 'images', 'keywords', 'fix-plan', 'suite', 'functions'].includes(mode))
    throw new ToolError('mode must be all|graph|content|images|keywords|fix-plan|suite|functions');
  if (args.framework && !FRAMEWORKS.includes(args.framework))
    throw new ToolError(`framework must be one of ${FRAMEWORKS.join(', ')}`);
  const { dir, pages, fileInfo } = await loadPages(target, { base });
  if (!pages.length) throw new ToolError(`no .html pages found in ${target}`);
  const graph = buildLinkGraph(pages);
  if (mode === 'graph') return graph;
  if (mode === 'content') return analyzeContent(pages);
  if (mode === 'keywords') return analyzeKeywordSuggestions(pages);
  if (mode === 'images') return analyzeImages(pages, { fileInfo });
  if (mode === 'functions') return analyzeFunctionRegistry();
  if (mode === 'suite') { for (const pg of pages) pg.html = await readFile(pg.file, 'utf8'); const r = analyzeAllSuite(pages, { base: base || 'https://example.com' }); for (const pg of pages) delete pg.html; return r; }
  const framework = await detectForDir(dir, pages, args.framework || null);
  const plan = frameworkFixPlan(pages, { framework, base, graph });
  if (mode === 'fix-plan') return { ...plan, dryRun: true, note: 'Suggested files only — nothing written or merged. Create them with: node scripts/intel.mjs fix-plan <dir> --write' };
  for (const pg of pages) pg.html = await readFile(pg.file, 'utf8'); const suite = analyzeAllSuite(pages, { base: base || 'https://example.com' }); for (const pg of pages) delete pg.html;
  return combineIntel([graph, analyzeContent(pages), analyzeImages(pages, { fileInfo }), analyzeKeywordSuggestions(pages), suite, plan]);
}

async function runAuto(args){
  const url=needString(args,'url');
  if(!/^https?:\/\//.test(url))throw new ToolError('"url" must start with http:// or https://');
  const render=args.render==null?'auto':args.render;
  if(!['auto','never'].includes(render)&&render!==true&&render!==false)throw new ToolError('render must be "auto" or "never"');
  const {config,configPath}=await configFor(null,args);
  const result=await autoAudit(url,{maxPages:optInt(args,'maxPages',50,1,100000),
    maxDepth:optInt(args,'maxDepth',3,0,50),lang:args.lang||'en',
    render:render===false?'never':render,timeoutMs:optInt(args,'timeoutMs',30000,100,120000),
    allowPrivate:!!args.allowPrivate,config});
  return {...result,...(configPath?{configPath}:{})};
}
const RUNNERS = { auto: runAuto, audit: runAudit, 'fix-plan': runFixPlan, drift: runDrift, crawl: runCrawl, intel: runIntel };

export async function callTool(name, args = {}) {
  const run = RUNNERS[name];
  if (!run) return null; // caller maps to JSON-RPC -32602
  try {
    const structured = await run(args || {});
    return {
      content: [{ type: 'text', text: JSON.stringify(structured, null, 2) }],
      structuredContent: structured,
      isError: false,
    };
  } catch (e) {
    return {
      content: [{ type: 'text', text: `Mendserp ${name} failed: ${e.message}` }],
      isError: true,
    };
  }
}

// One JSON-RPC message in, one response object (or null for notifications).
export async function handleMcpMessage(msg) {
  const reply = (id, result) => ({ jsonrpc: '2.0', id, result });
  const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string')
    return fail(msg?.id ?? null, -32600, 'Invalid Request: expected JSON-RPC 2.0 with a method');
  const { id, method, params } = msg;
  const isNotification = id == null;
  switch (method) {
    case 'initialize':
      return reply(id, {
        protocolVersion: typeof params?.protocolVersion === 'string' ? params.protocolVersion : MCP_PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'mendserp', version: MENDSERP_VERSION },
        instructions: 'Mendserp SEO audit tools. Start with audit (or crawl for a whole live site), present the score and top fixes with their observed evidence, use fix-plan for a dry-run plan (never auto-apply), drift to prove change vs a baseline, and intel for link-graph/content/image evidence. A score is a checklist result, not a ranking guarantee.',
      });
    case 'ping':
      return isNotification ? null : reply(id, {});
    case 'tools/list':
      return reply(id, { tools: MCP_TOOLS });
    case 'tools/call': {
      const name = params?.name;
      if (typeof name !== 'string' || !RUNNERS[name])
        return fail(id, -32602, `Unknown tool: ${JSON.stringify(name)} (available: ${Object.keys(RUNNERS).join(', ')})`);
      return reply(id, await callTool(name, params.arguments || {}));
    }
    default:
      if (isNotification) return null; // notifications/initialized, cancelled, …
      return fail(id, -32601, `Method not found: ${method}`);
  }
}

// stdio transport: newline-delimited JSON. Malformed lines get a -32700
// parse error and the server keeps running; EOF ends it cleanly.
export function serveMcpStdio({ input = process.stdin, output = process.stdout } = {}) {
  return new Promise(resolvePromise => {
    let buffer = '';
    let chain = Promise.resolve();
    input.setEncoding('utf8');
    input.on('data', chunk => {
      buffer += chunk;
      let nl;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        chain = chain.then(async () => {
          let msg;
          try { msg = JSON.parse(line); }
          catch {
            output.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: expected one JSON-RPC message per line' } }) + '\n');
            return;
          }
          const res = await handleMcpMessage(msg);
          if (res) output.write(JSON.stringify(res) + '\n');
        });
      }
    });
    input.on('end', () => { chain.then(resolvePromise); });
  });
}
