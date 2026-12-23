// Mendserp report i18n framework (v1.3, #31).
//
// English is the source language and the full report is always English.
// A locale adds a localized *core summary* section (score + fix-first
// list with translated check names) at the end of the Markdown report:
//   node scripts/audit.mjs ./dist --lang es
//   node scripts/intel.mjs graph ./dist --lang hi
//
// Shipped locales: en (source), bn (Bangla, since v0.5), es, hi, pt,
// fr, de (v1.3 core summary strings). Community locales are welcome:
// copy one entry below, translate `strings` and `checks`, keep the
// check ids identical, and open a PR — see docs/DEPTH.md#i18n.
// Untranslated check ids fall back to the English id, never to a guess.

export const LOCALES = {
  en: {
    name: 'English',
    strings: {
      heading: 'Fix these first', score: 'Score', health: 'Health',
      fixThis: 'Fix', allGood: 'Everything looks good. 🎉',
      issues: 'issues found', note: 'Full detail above is in English; this summary is localized.',
    },
    checks: {},
  },
  bn: {
    name: 'বাংলা (Bangla)',
    strings: {
      heading: 'আগে যা ঠিক করবেন', score: 'স্কোর', health: 'স্বাস্থ্য',
      fixThis: 'ঠিক করুন', allGood: 'সব ঠিক আছে। 🎉',
      issues: 'টি সমস্যা পাওয়া গেছে', note: 'বিস্তারিত রিপোর্ট উপরে ইংরেজিতে; এই সারাংশ বাংলায়।',
    },
    checks: { title: 'টাইটেল', 'title-length': 'টাইটেলের দৈর্ঘ্য', 'meta-description': 'মেটা ডেসক্রিপশন', 'meta-description-length': 'মেটা ডেসক্রিপশনের দৈর্ঘ্য', canonical: 'ক্যানোনিকাল লিংক', 'canonical-match': 'ক্যানোনিকাল মিল', viewport: 'মোবাইল ভিউপোর্ট', lang: 'ভাষা (lang)', 'open-graph': 'সোশ্যাল শেয়ার (Open Graph)', 'twitter-card': 'Twitter কার্ড', h1: 'প্রধান হেডিং (H1)', 'heading-order': 'হেডিংয়ের ক্রম', 'image-alt': 'ছবির alt টেক্সট', 'image-dimensions': 'ছবির width/height', schema: 'Schema ডেটা', 'robots-txt': 'robots.txt', sitemap: 'sitemap.xml', 'llms-txt': 'llms.txt (AI সার্চ)', favicon: 'ফেভিকন', indexable: 'সার্চে দেখানো যাবে কিনা', https: 'HTTPS', 'broken-internal-links': 'ভাঙা ভেতরের লিংক', 'duplicate-titles': 'একই টাইটেল বারবার', 'duplicate-descriptions': 'একই ডেসক্রিপশন বারবার', 'page-weight': 'পেজের ওজন', 'render-blocking': 'রেন্ডার-ব্লকিং স্ক্রিপ্ট', hreflang: 'hreflang ভাষা টার্গেটিং', 'favicon-sizes': 'ফেভিকনের সাইজ', 'schema-types': 'Schema টাইপ', 'word-count': 'শব্দ সংখ্যা (পাতলা কনটেন্ট)', 'internal-links': 'ভেতরের লিংক', 'external-links': 'বাইরের লিংক', 'robots-crawlers': 'robots.txt-এ ক্রলার ব্লক', 'js-rendering': 'JavaScript রেন্ডারিং সতর্কতা', 'hreflang-reciprocal': 'hreflang পারস্পরিক লিংক' },
  },
  es: {
    name: 'Español',
    strings: {
      heading: 'Corrige esto primero', score: 'Puntuación', health: 'Salud',
      fixThis: 'Corrige', allGood: 'Todo está bien. 🎉',
      issues: 'problemas encontrados', note: 'El informe completo está en inglés; este resumen está localizado.',
    },
    checks: { title: 'Título', 'title-length': 'Longitud del título', 'meta-description': 'Meta descripción', 'meta-description-length': 'Longitud de la meta descripción', canonical: 'Enlace canónico', 'canonical-match': 'Coincidencia canónica', viewport: 'Viewport móvil', lang: 'Idioma (lang)', 'open-graph': 'Open Graph (redes sociales)', 'twitter-card': 'Tarjeta de Twitter', h1: 'Encabezado principal (H1)', 'heading-order': 'Orden de encabezados', 'image-alt': 'Texto alt de imágenes', 'image-dimensions': 'Ancho/alto de imágenes', schema: 'Datos Schema', 'robots-txt': 'robots.txt', sitemap: 'sitemap.xml', 'llms-txt': 'llms.txt (búsqueda con IA)', favicon: 'Favicon', indexable: 'Indexable en buscadores', https: 'HTTPS', 'broken-internal-links': 'Enlaces internos rotos', 'duplicate-titles': 'Títulos duplicados', 'duplicate-descriptions': 'Descripciones duplicadas', 'page-weight': 'Peso de la página', 'render-blocking': 'Scripts que bloquean el renderizado', hreflang: 'hreflang (idiomas)', 'favicon-sizes': 'Tamaños de favicon', 'schema-types': 'Tipos de Schema', 'word-count': 'Número de palabras (contenido pobre)', 'internal-links': 'Enlaces internos', 'external-links': 'Enlaces externos', 'robots-crawlers': 'Robots bloqueados en robots.txt', 'js-rendering': 'Aviso de renderizado JavaScript', 'hreflang-reciprocal': 'hreflang recíproco' },
  },
  hi: {
    name: 'हिन्दी (Hindi)',
    strings: {
      heading: 'पहले इन्हें ठीक करें', score: 'स्कोर', health: 'स्थिति',
      fixThis: 'ठीक करें', allGood: 'सब ठीक है। 🎉',
      issues: 'समस्याएँ मिलीं', note: 'पूरी रिपोर्ट ऊपर अंग्रेज़ी में है; यह सारांश स्थानीय भाषा में है।',
    },
    checks: { title: 'शीर्षक', 'title-length': 'शीर्षक की लंबाई', 'meta-description': 'मेटा विवरण', 'meta-description-length': 'मेटा विवरण की लंबाई', canonical: 'कैनोनिकल लिंक', 'canonical-match': 'कैनोनिकल मेल', viewport: 'मोबाइल व्यूपोर्ट', lang: 'भाषा (lang)', 'open-graph': 'Open Graph (सोशल शेयर)', 'twitter-card': 'Twitter कार्ड', h1: 'मुख्य शीर्षक (H1)', 'heading-order': 'शीर्षकों का क्रम', 'image-alt': 'छवि alt टेक्स्ट', 'image-dimensions': 'छवि width/height', schema: 'Schema डेटा', 'robots-txt': 'robots.txt', sitemap: 'sitemap.xml', 'llms-txt': 'llms.txt (AI खोज)', favicon: 'फ़ेविकॉन', indexable: 'खोज में दिख सकता है', https: 'HTTPS', 'broken-internal-links': 'टूटे आंतरिक लिंक', 'duplicate-titles': 'दोहराए शीर्षक', 'duplicate-descriptions': 'दोहराए विवरण', 'page-weight': 'पेज का वज़न', 'render-blocking': 'रेंडर-ब्लॉकिंग स्क्रिप्ट', hreflang: 'hreflang भाषा लक्ष्य', 'favicon-sizes': 'फ़ेविकॉन आकार', 'schema-types': 'Schema प्रकार', 'word-count': 'शब्द संख्या (पतली सामग्री)', 'internal-links': 'आंतरिक लिंक', 'external-links': 'बाहरी लिंक', 'robots-crawlers': 'robots.txt में क्रॉलर ब्लॉक', 'js-rendering': 'JavaScript रेंडरिंग चेतावनी', 'hreflang-reciprocal': 'hreflang पारस्परिक लिंक' },
  },
  pt: {
    name: 'Português',
    strings: {
      heading: 'Corrija isto primeiro', score: 'Pontuação', health: 'Saúde',
      fixThis: 'Corrija', allGood: 'Está tudo bem. 🎉',
      issues: 'problemas encontrados', note: 'O relatório completo está em inglês; este resumo está localizado.',
    },
    checks: { title: 'Título', 'title-length': 'Comprimento do título', 'meta-description': 'Meta descrição', 'meta-description-length': 'Comprimento da meta descrição', canonical: 'Link canônico', 'canonical-match': 'Correspondência canônica', viewport: 'Viewport móvel', lang: 'Idioma (lang)', 'open-graph': 'Open Graph (redes sociais)', 'twitter-card': 'Cartão do Twitter', h1: 'Título principal (H1)', 'heading-order': 'Ordem dos títulos', 'image-alt': 'Texto alt das imagens', 'image-dimensions': 'Largura/altura das imagens', schema: 'Dados Schema', 'robots-txt': 'robots.txt', sitemap: 'sitemap.xml', 'llms-txt': 'llms.txt (busca com IA)', favicon: 'Favicon', indexable: 'Indexável nos buscadores', https: 'HTTPS', 'broken-internal-links': 'Links internos quebrados', 'duplicate-titles': 'Títulos duplicados', 'duplicate-descriptions': 'Descrições duplicadas', 'page-weight': 'Peso da página', 'render-blocking': 'Scripts que bloqueiam a renderização', hreflang: 'hreflang (idiomas)', 'favicon-sizes': 'Tamanhos de favicon', 'schema-types': 'Tipos de Schema', 'word-count': 'Número de palavras (conteúdo fraco)', 'internal-links': 'Links internos', 'external-links': 'Links externos', 'robots-crawlers': 'Robôs bloqueados no robots.txt', 'js-rendering': 'Aviso de renderização JavaScript', 'hreflang-reciprocal': 'hreflang recíproco' },
  },
  fr: {
    name: 'Français',
    strings: {
      heading: 'Corrigez ceci en premier', score: 'Score', health: 'Santé',
      fixThis: 'Corrigez', allGood: 'Tout va bien. 🎉',
      issues: 'problèmes trouvés', note: 'Le rapport complet est en anglais ; ce résumé est localisé.',
    },
    checks: { title: 'Titre', 'title-length': 'Longueur du titre', 'meta-description': 'Méta description', 'meta-description-length': 'Longueur de la méta description', canonical: 'Lien canonique', 'canonical-match': 'Correspondance canonique', viewport: 'Viewport mobile', lang: 'Langue (lang)', 'open-graph': 'Open Graph (réseaux sociaux)', 'twitter-card': 'Carte Twitter', h1: 'Titre principal (H1)', 'heading-order': 'Ordre des titres', 'image-alt': 'Texte alt des images', 'image-dimensions': 'Largeur/hauteur des images', schema: 'Données Schema', 'robots-txt': 'robots.txt', sitemap: 'sitemap.xml', 'llms-txt': 'llms.txt (recherche IA)', favicon: 'Favicon', indexable: 'Indexable par les moteurs', https: 'HTTPS', 'broken-internal-links': 'Liens internes cassés', 'duplicate-titles': 'Titres en double', 'duplicate-descriptions': 'Descriptions en double', 'page-weight': 'Poids de la page', 'render-blocking': 'Scripts bloquant le rendu', hreflang: 'hreflang (langues)', 'favicon-sizes': 'Tailles de favicon', 'schema-types': 'Types Schema', 'word-count': 'Nombre de mots (contenu faible)', 'internal-links': 'Liens internes', 'external-links': 'Liens externes', 'robots-crawlers': 'Robots bloqués dans robots.txt', 'js-rendering': 'Avertissement de rendu JavaScript', 'hreflang-reciprocal': 'hreflang réciproque' },
  },
  de: {
    name: 'Deutsch',
    strings: {
      heading: 'Zuerst beheben', score: 'Punktzahl', health: 'Zustand',
      fixThis: 'Beheben:', allGood: 'Alles in Ordnung. 🎉',
      issues: 'Probleme gefunden', note: 'Der vollständige Bericht ist auf Englisch; diese Zusammenfassung ist lokalisiert.',
    },
    checks: { title: 'Titel', 'title-length': 'Titellänge', 'meta-description': 'Meta-Beschreibung', 'meta-description-length': 'Länge der Meta-Beschreibung', canonical: 'Canonical-Link', 'canonical-match': 'Canonical-Übereinstimmung', viewport: 'Mobiler Viewport', lang: 'Sprache (lang)', 'open-graph': 'Open Graph (Social Media)', 'twitter-card': 'Twitter-Karte', h1: 'Hauptüberschrift (H1)', 'heading-order': 'Überschriften-Reihenfolge', 'image-alt': 'Alt-Text der Bilder', 'image-dimensions': 'Bildbreite/-höhe', schema: 'Schema-Daten', 'robots-txt': 'robots.txt', sitemap: 'sitemap.xml', 'llms-txt': 'llms.txt (KI-Suche)', favicon: 'Favicon', indexable: 'In Suchmaschinen sichtbar', https: 'HTTPS', 'broken-internal-links': 'Kaputte interne Links', 'duplicate-titles': 'Doppelte Titel', 'duplicate-descriptions': 'Doppelte Beschreibungen', 'page-weight': 'Seitengewicht', 'render-blocking': 'Render-blockierende Skripte', hreflang: 'hreflang (Sprachen)', 'favicon-sizes': 'Favicon-Größen', 'schema-types': 'Schema-Typen', 'word-count': 'Wortzahl (dünner Inhalt)', 'internal-links': 'Interne Links', 'external-links': 'Externe Links', 'robots-crawlers': 'Blockierte Crawler in robots.txt', 'js-rendering': 'JavaScript-Rendering-Warnung', 'hreflang-reciprocal': 'Gegenseitiges hreflang' },
  },
};

export const SUPPORTED_LANGS = Object.keys(LOCALES);
export const normalizeLang = lang => {
  const code = String(lang || 'en').toLowerCase().split(/[-_]/)[0];
  return LOCALES[code] ? code : null;
};
export const checkName = (id, lang = 'en') =>
  LOCALES[normalizeLang(lang) || 'en'].checks[id] || id;

// Localized core summary for an audit result (score + fix-first list).
// Returns '' for English (the report itself is the summary) and for
// unknown languages — callers validate --lang and error readably.
export function localizedSummary(result, lang = 'en') {
  const code = normalizeLang(lang);
  if (!code || code === 'en') return '';
  const s = LOCALES[code].strings;
  const fixes = (result.topFixes || []).map((c, i) =>
    `${i + 1}. **${checkName(c.id, code)}** — ${s.fixThis}${code === 'bn' ? '' : ' '}`.trimEnd() +
    (code === 'bn' ? '।' : ''));
  return `\n## ${s.heading} (${LOCALES[code].name})\n` +
    `${s.score}: **${result.score}/100**\n` +
    (fixes.length ? fixes.join('\n') : s.allGood) +
    `\n\n_${s.note}_\n`;
}

// Same idea for intel/depth results (health + issue count + top issues).
export function localizedIntelSummary(result, lang = 'en') {
  const code = normalizeLang(lang);
  if (!code || code === 'en') return '';
  const s = LOCALES[code].strings;
  const top = (result.issues || []).slice(0, 10).map((i, n) =>
    `${n + 1}. **${checkName(i.id, code)}** — \`${i.page}\``);
  return `\n## ${s.heading} (${LOCALES[code].name})\n` +
    `${s.health}: **${result.health}%** · ${(result.issues || []).length} ${s.issues}\n` +
    (top.length ? top.join('\n') : s.allGood) +
    `\n\n_${s.note}_\n`;
}
