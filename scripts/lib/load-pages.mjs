// Shared loader: site folder (or one HTML file) -> normalized pages for
// the v1.0 intelligence analyzers, plus local image facts (bytes +
// intrinsic size from file headers). Used by intel.mjs, audit.mjs
// (--intel) and fix.mjs (--framework).
import { readFile, stat, readdir } from 'node:fs/promises';
import { join, dirname, relative, basename, resolve } from 'node:path';
import { listHtml } from './seo.mjs';
import { extractPage, parseImageSize, detectFramework } from './intel.mjs';

export async function loadPages(target, { base = null, cap = 500 } = {}) {
  const st = await stat(target);
  const dir = st.isDirectory() ? target : dirname(target);
  const files = st.isDirectory() ? await listHtml(dir) : [target];
  const pages = [], fileInfo = {};
  for (const file of files.slice(0, cap)) {
    const rel = st.isDirectory() ? relative(dir, file).replace(/\\/g, '/') : basename(file);
    const urlPath = '/' + (rel === 'index.html' ? '' : rel.replace(/\/index\.html$/, '/'));
    const html = await readFile(file, 'utf8');
    const pg = extractPage(html, base ? base.replace(/\/$/, '') + urlPath : urlPath);
    pg.file = file; pg.rel = rel;
    pages.push(pg);
    for (const img of pg.images) {
      if (!img.src || /^(https?:)?\/\//i.test(img.src) || img.src.startsWith('data:')) continue;
      const imgPath = img.src.startsWith('/')
        ? join(dir, img.src.slice(1).split(/[?#]/)[0])
        : resolve(dirname(file), img.src.split(/[?#]/)[0]);
      try {
        const info = await stat(imgPath);
        const buf = await readFile(imgPath);
        fileInfo[img.src] = { bytes: info.size, intrinsic: parseImageSize(buf.subarray(0, 65536)) };
      } catch { /* remote/missing image: format-only analysis */ }
    }
  }
  return { dir, pages, fileInfo, truncated: files.length > cap, totalFiles: files.length };
}

async function walkNames(dir, prefix = '') {
  let out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === 'mendserp-fixes') continue;
    const rel = prefix ? prefix + '/' + e.name : e.name;
    if (e.isDirectory()) out = out.concat(await walkNames(join(dir, e.name), rel));
    else out.push(rel);
  }
  return out;
}
export const FRAMEWORKS = ['next', 'astro', 'wordpress', 'shopify', 'hugo', 'nuxt', 'static'];
export async function detectForDir(dir, pages, forced = null) {
  if (forced) return forced;
  let names = [], pkg = null;
  try { names = await walkNames(dir); } catch { /* single file */ }
  try { pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')); } catch { /* none */ }
  const detected = detectFramework(names, pkg);
  if (detected !== 'static') return detected;
  const fromHtml = pages.find(p => p.framework)?.framework;
  return fromHtml === 'Next.js' ? 'next' : fromHtml === 'Astro' ? 'astro' : 'static';
}
