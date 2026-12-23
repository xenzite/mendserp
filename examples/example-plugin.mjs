// Example Mendserp community plugin (v1.3, #29).
//
// Copy this file into your project, adapt the checks, then register it
// in mendserp.config.json next to your site:
//
//   { "plugins": ["./mendserp-plugins/example-plugin.mjs"] }
//
// Run:  node scripts/intel.mjs plugins ./my-site
//   or: node scripts/audit.mjs ./my-site        (plugins run too)
//
// A plugin is local code and runs with your permissions — only load
// plugins you trust. Full API: docs/PLUGINS.md.

export default {
  name: 'example-plugin',
  version: '1.0.0',
  description: 'Two starter checks: contact link everywhere, no placeholder copy.',
  checks: [
    {
      id: 'example-contact-link',
      description: 'Every page links to the contact page',
      severity: 'medium',
      why: 'Visitors who cannot find how to contact you leave; every page should offer the path.',
      fix: '<a href="/contact">Contact us</a>  <!-- in the footer of every page -->',
      steps: ['Add a contact link to the shared footer.', 'Redeploy.'],
      // run(page) receives { url, title, description, canonical, lang,
      // h1, headings, text, wordCount, anchors, images, schemaTypes,
      // jsonLd, html }. Return true/false, or an object for detail:
      // { status: 'fail', evidence, solution, steps, verify }.
      run(page) {
        const found = page.anchors.some(a => /\/contact(\/|$|\?)/i.test(a.href || ''));
        return found ? true : {
          status: 'fail',
          evidence: `${page.url} has ${page.anchors.length} link(s), none to /contact`,
        };
      },
    },
    {
      id: 'example-no-placeholder',
      description: 'No lorem ipsum / TODO placeholder copy ships',
      severity: 'high',
      why: 'Placeholder copy destroys trust and can be indexed as your real content.',
      fix: 'MANUAL: replace placeholder text with real copy, or remove the section.',
      run(page) {
        const hit = page.text.match(/lorem ipsum|TODO:|FIXME:/i);
        return hit ? { status: 'fail', evidence: `${page.url} contains "${hit[0]}"` } : true;
      },
    },
  ],
};
