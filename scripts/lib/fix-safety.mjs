// Fix safety classification by reversibility and blast radius — not by
// model confidence. A wrong canonical or redirect is only technically
// reversible: nobody notices in time, so practically it is not. Those
// fixes stage for human approval even when the tool is sure. Read-only /
// metadata fixes that are reversible and verifiable are the only ones
// eligible for --safe-only application. User-visible copy/content
// changes stay human-approved longest (Mendserp never invents them;
// they remain MANUAL).
export const FIX_SAFETY = {
  viewport: { tier: 'safe', reversibility: 'reversible', blastRadius: 'page-metadata', approval: 'safe-only eligible' },
  'og-title': { tier: 'safe', reversibility: 'reversible', blastRadius: 'page-metadata', approval: 'safe-only eligible' },
  'og-description': { tier: 'safe', reversibility: 'reversible', blastRadius: 'page-metadata', approval: 'safe-only eligible' },
  'og-type': { tier: 'safe', reversibility: 'reversible', blastRadius: 'page-metadata', approval: 'safe-only eligible' },
  'twitter-card': { tier: 'safe', reversibility: 'reversible', blastRadius: 'page-metadata', approval: 'safe-only eligible' },
  lang: { tier: 'safe', reversibility: 'reversible', blastRadius: 'page-metadata', approval: 'safe-only eligible' },
  'image-dimensions': { tier: 'safe', reversibility: 'reversible', blastRadius: 'page-layout', approval: 'safe-only eligible' },
  canonical: { tier: 'staged', reversibility: 'technically reversible, practically not — a wrong canonical can deindex a page before anyone notices', blastRadius: 'indexing', approval: 'human approval required' },
  'og-url': { tier: 'staged', reversibility: 'technically reversible, practically not — shares/caches keep the wrong URL', blastRadius: 'sharing/indexing', approval: 'human approval required' },
  'robots.txt': { tier: 'staged', reversibility: 'technically reversible, practically not — a wrong rule can block crawling before anyone notices', blastRadius: 'site-wide crawling', approval: 'human approval required' },
  'sitemap.xml': { tier: 'staged', reversibility: 'reversible, but wrong URLs waste crawl and mislead indexation', blastRadius: 'site-wide indexing', approval: 'human approval required' },
  'llms.txt': { tier: 'staged', reversibility: 'reversible', blastRadius: 'site-wide AI discovery', approval: 'human approval required' },
  'suggested-schema.json': { tier: 'staged', reversibility: 'reversible, but wrong structured data misrepresents the site', blastRadius: 'site-wide structured data', approval: 'human approval required' },
  framework: { tier: 'staged', reversibility: 'varies by file — review before merging', blastRadius: 'app-wide', approval: 'human approval required' },
  redirect: { tier: 'staged', reversibility: 'technically reversible, practically not — a wrong redirect sends users/search engines to the wrong place until noticed', blastRadius: 'routing/indexing', approval: 'human approval required' },
};

export function classifyFix(kind) {
  return FIX_SAFETY[kind] || { tier: 'staged', reversibility: 'unknown — treat as not safely reversible', blastRadius: 'unknown', approval: 'human approval required' };
}

export function fixSafetyLabel(kind) {
  const c = classifyFix(kind);
  return c.tier === 'safe'
    ? `[safe: reversible, blast radius ${c.blastRadius}]`
    : `[staged — ${c.approval}: blast radius ${c.blastRadius}; ${c.reversibility}]`;
}
