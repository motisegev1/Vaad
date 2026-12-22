#!/usr/bin/env node
// Builds the static SEO pages from seo/articles.js:
//   public/articles/index.html          the article list (/articles/)
//   public/articles/<slug>/index.html   one page per article (/articles/<slug>/)
//   public/privacy/index.html           the privacy policy (/privacy/), from seo/privacy.js
//   public/terms/index.html             the terms of use (/terms/), from seo/terms.js
//   public/sitemap.xml                  home + article list + every article + privacy + terms
//
// Why static HTML and not React routes: the app uses HashRouter (vaad-ai.co.il/#/...), and search engines ignore
// everything after "#", so React pages would all be the home page to Google. Plain HTML files at real paths are
// indexed as they are, with no JavaScript needed.
//
// Runs before `npm start` and `npm run build` (package.json). `--production` also adds Google Analytics, with the
// ID from REACT_APP_GA_ID (environment, else .env.production.local / .env.production).
// The generated files are not committed (.gitignore): edit seo/articles.js / seo/privacy.js / seo/terms.js, never
// public/articles, public/privacy or public/terms.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { categories, articles } = require('./articles');
// Legal pages: same template (policyPage), one folder each at /<slug>/
const legalPages = [require('./privacy'), require('./terms')];

const SITE = 'https://vaad-ai.co.il';
const ROOT = path.resolve(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const OUT = path.join(PUBLIC, 'articles');
const production = process.argv.includes('--production');

// ---------- helpers ----------

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const heDate = (iso) =>
  new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`)
  );

const stripTags = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ');
const readMinutes = (a) => {
  const words = stripTags(a.body + ' ' + a.checklist.join(' ')).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 180)); // Hebrew reading pace
};

const icon = (name) => `<span class="icon" aria-hidden="true">${name}</span>`;

const readEnvFile = (file) => {
  try {
    return Object.fromEntries(
      fs
        .readFileSync(path.join(ROOT, file), 'utf8')
        .split(/\r?\n/)
        .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
        .filter(Boolean)
        .map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')])
    );
  } catch {
    return {};
  }
};

const gaId = () => {
  if (!production) return '';
  const id =
    process.env.REACT_APP_GA_ID ||
    readEnvFile('.env.production.local').REACT_APP_GA_ID ||
    readEnvFile('.env.production').REACT_APP_GA_ID ||
    '';
  // GTM-... (Google Tag Manager container) or G-... (Google Analytics 4 directly)
  return /^(GTM|G)-[A-Z0-9]+$/.test(id) ? id : '';
};

// Same loader as public/index.html: nothing loads without an ID, or with Do Not Track / Global Privacy Control
const analyticsSnippet = (id) => {
  if (!id) return '';
  const gtm = id.startsWith('GTM-');
  const init = gtm
    ? `window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });`
    : `window.gtag('js', new Date());
      window.gtag('config', id);`;
  return `
  <script>
    (function () {
      if (navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true) return;
      var id = '${id}';
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer.push(arguments); };
      ${init}
      var s = document.createElement('script');
      s.async = true;
      s.src = 'https://www.googletagmanager.com/${gtm ? 'gtm.js' : 'gtag/js'}?id=' + id;
      document.head.appendChild(s);
    })();
  </script>`;
};

// ---------- page chrome ----------

const header = (active) => `
<a class="skip-link" href="#content">דלג לתוכן</a>
<header class="site-header">
  <div class="container">
    <a class="brand" href="/" aria-label="וועד AI - דף הבית">
      <img src="/articles/vaad-icon.svg" alt="" width="38" height="38">
      <span class="brand-text">
        <span class="brand-name">וועד AI</span>
        <span class="brand-tag">ניהול ועד בית חכם</span>
      </span>
    </a>
    <nav class="site-nav" aria-label="ניווט ראשי">
      <a href="/">דף הבית</a>
      <a href="/articles/"${active === 'list' ? ' aria-current="page"' : active === 'article' ? ' aria-current="true"' : ''}>מדריכים ומאמרים</a>
    </nav>
    <div class="header-actions">
      <a class="btn btn-outline" href="/#/login">התחברות</a>
      <a class="btn btn-primary" href="/#/register"><span class="only-narrow">הרשמה</span><span class="only-wide">הקמת בניין בחינם</span></a>
    </div>
  </div>
</header>`;

const footer = () => `
<footer class="site-footer">
  <div class="container">
    <a class="brand" href="/" aria-label="וועד AI - דף הבית">
      <img src="/articles/vaad-icon.svg" alt="" width="38" height="38">
      <span class="brand-text"><span class="brand-name">וועד AI</span></span>
    </a>
    <small>© ${new Date().getFullYear()} וועד AI — ניהול ועד בית חכם. כל הזכויות שמורות</small>
    <nav aria-label="קישורי תחתית">
      <a href="/">דף הבית</a>
      <a href="/articles/">מדריכים ומאמרים</a>
      <a href="/#/login">כניסה למערכת</a>
      <a href="/#/register">הרשמה</a>
      <a href="/privacy/">מדיניות פרטיות</a>
      <a href="/terms/">תנאי שימוש</a>
    </nav>
    <!-- Same notice as the landing page footer (src/Pages/LandingPage/LandingPage.jsx) -->
    <p class="privacy-note">האתר עושה שימוש בעוגיות ובכלי סטטיסטיקה, כולל Google Analytics, כדי להבין איך משתמשים בו ולשפר את השירות (למשל עמודים שנצפו, עומק גלילה וסוג מכשיר). הנתונים נאספים ללא שם, טלפון או כתובת מייל, ודפדפן עם הגדרת &quot;Do Not Track&quot; אינו נמדד.</p>
  </div>
</footer>`;

const page = ({ title, description, urlPath, ogType = 'website', jsonLd = [], active, body, cssVersion, ga, extraHead = '' }) => {
  const url = SITE + urlPath;
  return `<!DOCTYPE html>
<!-- Generated by seo/build.js from seo/articles.js / privacy.js / terms.js. Do not edit: changes here are overwritten. -->
<html lang="he" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${url}">
  <meta name="theme-color" content="#059669">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <link rel="icon" href="/favicon.ico" sizes="any">
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">

  <meta property="og:type" content="${ogType}">
  <meta property="og:site_name" content="וועד AI">
  <meta property="og:locale" content="he_IL">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:image" content="${SITE}/og-image.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="וועד AI - ניהול ועד הבית במקום אחד">
  <meta name="twitter:card" content="summary_large_image">
${extraHead}
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Assistant:wght@400;600;700&family=Heebo:wght@600;700;800&display=swap" rel="stylesheet">
  <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block" rel="stylesheet">
  <link rel="stylesheet" href="/articles/site.css?v=${cssVersion}">
${jsonLd.map((d) => `  <script type="application/ld+json">${JSON.stringify(d)}</script>`).join('\n')}${analyticsSnippet(ga)}
</head>
<body>
${header(active)}
<main id="content">
${body}
</main>
${footer()}
</body>
</html>
`;
};

const breadcrumbLd = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: SITE + it.path })),
});

const publisher = {
  '@type': 'Organization',
  name: 'וועד AI',
  url: SITE + '/',
  logo: { '@type': 'ImageObject', url: SITE + '/icons/icon-512x512.png' },
};

// ---------- pages ----------

const LIST_TITLE = 'מדריכים מעשיים לניהול ועד בית, גבייה וחוק המקרקעין';
const LIST_DESCRIPTION =
  'מדריכים ומאמרים לוועדי בית וחברות ניהול: גביית דמי ועד, זכויות וחובות לפי חוק המקרקעין, בניית תקציב שנתי וניהול שקוף של הבניין.';

const ctaBanner = () => `
  <section class="cta-banner" aria-labelledby="cta-title">
    <div>
      <h2 id="cta-title">מוכנים להכניס סדר ושקיפות לבניין?</h2>
      <p>פתחו חשבון ועד תוך שתי דקות • 14 יום ניסיון חינם, ללא כרטיס אשראי</p>
    </div>
    <a class="btn btn-light btn-lg" href="/#/register">התחל בחינם עכשיו ${icon('arrow_back')}</a>
  </section>`;

const listPage = (sorted, ctx) => {
  const usedCategories = Object.keys(categories).filter((c) => sorted.some((a) => a.category === c));
  const cards = sorted
    .map(
      (a) => `
    <article class="card" data-category="${a.category}">
      <div class="card-meta">
        <span class="chip">${esc(categories[a.category])}</span>
        <span class="read">${icon('schedule')} ${readMinutes(a)} דקות קריאה</span>
      </div>
      <h2><a href="/articles/${a.slug}/">${esc(a.title)}</a></h2>
      <p>${esc(a.excerpt)}</p>
      <time datetime="${a.updated || a.published}">${heDate(a.updated || a.published)}</time>
    </article>`
    )
    .join('');

  const body = `
<div class="container">
  <nav class="breadcrumb" aria-label="פירורי לחם">
    <ol>
      <li><a href="/">דף הבית</a></li>
      <li><span aria-current="page">מדריכים ומאמרים</span></li>
    </ol>
  </nav>
  <section class="page-intro">
    <span class="chip">${icon('menu_book')} מרכז הידע של וועד AI</span>
    <h1 style="margin-top:12px">${esc(LIST_TITLE)}</h1>
    <p class="lead">כל מה שוועד בית צריך לדעת, בשפה פשוטה: איך גובים בלי לריב עם השכנים, מה החוק מתיר ואוסר, ואיך מתכננים תקציב שלא מפתיע באמצע השנה.</p>
    <div class="filters" role="group" aria-label="סינון לפי קטגוריה">
      <button type="button" class="filter" data-filter="all" aria-pressed="true">הכל</button>
      ${usedCategories
        .map((c) => `<button type="button" class="filter" data-filter="${c}" aria-pressed="false">${esc(categories[c])}</button>`)
        .join('\n      ')}
    </div>
    <p class="lead" id="filter-status" aria-live="polite" style="font-size:14px;margin-top:12px"></p>
  </section>
  <div class="card-grid">${cards}
  </div>
  ${ctaBanner()}
</div>
<script>
  (function () {
    var buttons = document.querySelectorAll('.filter');
    var cards = document.querySelectorAll('.card');
    var status = document.getElementById('filter-status');
    function apply(filter) {
      var shown = 0;
      buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.filter === filter)); });
      cards.forEach(function (c) {
        var match = filter === 'all' || c.dataset.category === filter;
        c.hidden = !match;
        if (match) shown++;
      });
      status.textContent = 'מוצגים ' + shown + ' מדריכים';
      history.replaceState(null, '', filter === 'all' ? location.pathname : location.pathname + '?category=' + filter);
    }
    buttons.forEach(function (b) { b.addEventListener('click', function () { apply(b.dataset.filter); }); });
    var initial = new URLSearchParams(location.search).get('category');
    if (initial && document.querySelector('.filter[data-filter="' + initial + '"]')) apply(initial);
  })();
</script>`;

  return page({
    title: `${LIST_TITLE} | וועד AI`,
    description: LIST_DESCRIPTION,
    urlPath: '/articles/',
    active: 'list',
    body,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: LIST_TITLE,
        description: LIST_DESCRIPTION,
        url: SITE + '/articles/',
        inLanguage: 'he-IL',
        publisher,
      },
      breadcrumbLd([
        { name: 'דף הבית', path: '/' },
        { name: 'מדריכים ומאמרים', path: '/articles/' },
      ]),
    ],
    ...ctx,
  });
};

const articlePage = (a, sorted, ctx) => {
  const date = a.updated || a.published;
  const toc = [...a.body.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g)].map((m) => ({ id: m[1], text: stripTags(m[2]).trim() }));
  // Related: same category first, then the newest of the rest
  const related = sorted
    .filter((o) => o.slug !== a.slug)
    .sort((x, y) => (y.category === a.category) - (x.category === a.category))
    .slice(0, 4);

  const body = `
<div class="container">
  <nav class="breadcrumb" aria-label="פירורי לחם">
    <ol>
      <li><a href="/">דף הבית</a></li>
      <li><a href="/articles/">מדריכים ומאמרים</a></li>
      <li><span aria-current="page">${esc(a.title)}</span></li>
    </ol>
  </nav>
  <div class="article-layout">
    <article class="article-main">
      <header class="article-head">
        <a class="chip" href="/articles/?category=${a.category}" style="align-self:flex-start;text-decoration:none">${esc(categories[a.category])}</a>
        <h1>${esc(a.title)}</h1>
        <div class="article-meta">
          <span>${icon('calendar_today')} <time datetime="${date}">${a.updated ? 'עודכן ב-' : ''}${heDate(date)}</time></span>
          <span>${icon('schedule')} ${readMinutes(a)} דקות קריאה</span>
          <span>${icon('edit_note')} צוות וועד AI</span>
        </div>
      </header>
      <div class="prose">
${a.body.trim()}
        <section class="checklist" aria-labelledby="checklist-title">
          <h2 id="checklist-title">${icon('task_alt')} צ׳קליסט מהיר לוועד הבית</h2>
          <ul>
            ${a.checklist.map((c) => `<li>${icon('check_circle')}<span>${esc(c)}</span></li>`).join('\n            ')}
          </ul>
        </section>
      </div>
    </article>

    <aside class="article-aside" aria-label="מידע נוסף">
      <section class="aside-card promo">
        <h2>מנהלים ועד בית? תנו למערכת לעבוד בשבילכם</h2>
        <p>גבייה אוטומטית, הוצאות בזמן אמת ופורטל אישי לכל דייר.</p>
        <ul>
          <li>${icon('check_circle')} 14 יום ניסיון חינם</li>
          <li>${icon('check_circle')} ללא כרטיס אשראי</li>
          <li>${icon('check_circle')} הקמת בניין תוך 2 דקות</li>
        </ul>
        <a class="btn btn-light" href="/#/register">הקמת בניין בחינם ${icon('arrow_back')}</a>
      </section>
      ${
        toc.length
          ? `<nav class="aside-card toc" aria-labelledby="toc-title">
        <h2 id="toc-title">בעמוד הזה</h2>
        <ol>
          ${toc.map((t) => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`).join('\n          ')}
        </ol>
      </nav>`
          : ''
      }
      ${
        related.length
          ? `<section class="aside-card" aria-labelledby="related-title">
        <h2 id="related-title">מדריכים נוספים</h2>
        <ul class="related">
          ${related.map((o) => `<li><a href="/articles/${o.slug}/">${icon('arrow_back')}<span>${esc(o.title)}</span></a></li>`).join('\n          ')}
        </ul>
      </section>`
          : ''
      }
    </aside>
  </div>
  ${ctaBanner()}
</div>`;

  return page({
    title: a.metaTitle || `${a.title} | וועד AI`,
    description: a.description,
    urlPath: `/articles/${a.slug}/`,
    ogType: 'article',
    active: 'article',
    extraHead: `  <meta property="article:published_time" content="${a.published}">\n  <meta property="article:modified_time" content="${date}">\n  <meta property="article:section" content="${esc(categories[a.category])}">`,
    body,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: a.title,
        description: a.description,
        image: SITE + '/og-image.jpg',
        datePublished: a.published,
        dateModified: date,
        inLanguage: 'he-IL',
        mainEntityOfPage: SITE + `/articles/${a.slug}/`,
        articleSection: categories[a.category],
        author: { '@type': 'Organization', name: 'וועד AI', url: SITE + '/' },
        publisher,
      },
      breadcrumbLd([
        { name: 'דף הבית', path: '/' },
        { name: 'מדריכים ומאמרים', path: '/articles/' },
        { name: a.title, path: `/articles/${a.slug}/` },
      ]),
    ],
    ...ctx,
  });
};

const policyPage = (p, ctx) => {
  const urlPath = `/${p.slug}/`;
  const body = `
<div class="container">
  <nav class="breadcrumb" aria-label="פירורי לחם">
    <ol>
      <li><a href="/">דף הבית</a></li>
      <li><span aria-current="page">${esc(p.crumb)}</span></li>
    </ol>
  </nav>
  <div class="article-layout">
    <article class="article-main">
      <header class="article-head">
        <span class="chip" style="align-self:flex-start">${icon(p.chipIcon)} ${esc(p.chip)}</span>
        <h1>${esc(p.title)}</h1>
        <div class="article-meta">
          <span>${icon('calendar_today')} עדכון אחרון: <time datetime="${p.updated}">${heDate(p.updated)}</time></span>
        </div>
      </header>
      <nav class="policy-toc" aria-labelledby="policy-toc-title">
        <h2 id="policy-toc-title">תוכן עניינים</h2>
        <ol>
          ${p.sections.map((s) => `<li><a href="#${s.id}">${esc(s.title)}</a></li>`).join('\n          ')}
        </ol>
      </nav>
      <div class="prose">
${p.sections.map((s, i) => `        <section aria-labelledby="${s.id}">
          <h2 id="${s.id}">${i + 1}. ${esc(s.title)}</h2>
${s.body.trim()}
        </section>`).join('\n')}
      </div>
    </article>

    <aside class="article-aside" aria-label="מידע נוסף">
      <section class="aside-card" aria-labelledby="contact-title">
        <h2 id="contact-title">${esc(p.contactTitle)}</h2>
        <p style="margin:0;font-size:15px;line-height:22px;color:var(--on-surface-variant)">${esc(p.contactText)}</p>
        <a class="btn btn-primary" href="mailto:${p.contactEmail}">${icon('mail')} ${p.contactEmail}</a>
      </section>
      <nav class="aside-card toc" aria-labelledby="aside-toc-title">
        <h2 id="aside-toc-title">בעמוד הזה</h2>
        <ol>
          ${p.sections.map((s) => `<li><a href="#${s.id}">${esc(s.title)}</a></li>`).join('\n          ')}
        </ol>
      </nav>
    </aside>
  </div>
</div>`;

  return page({
    title: p.metaTitle,
    description: p.description,
    urlPath,
    active: p.slug,
    body,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: p.title,
        description: p.description,
        url: SITE + urlPath,
        inLanguage: 'he-IL',
        dateModified: p.updated,
        publisher,
      },
      breadcrumbLd([
        { name: 'דף הבית', path: '/' },
        { name: p.crumb, path: urlPath },
      ]),
    ],
    ...ctx,
  });
};

const sitemap = (sorted) => {
  const newest = sorted.map((a) => a.updated || a.published).sort().pop();
  const urls = [
    { loc: '/', changefreq: 'weekly', priority: '1.0' },
    { loc: '/articles/', lastmod: newest, changefreq: 'weekly', priority: '0.8' },
    ...sorted.map((a) => ({ loc: `/articles/${a.slug}/`, lastmod: a.updated || a.published, changefreq: 'monthly', priority: '0.7' })),
    ...legalPages.map((p) => ({ loc: `/${p.slug}/`, lastmod: p.updated, changefreq: 'yearly', priority: '0.3' })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generated by seo/build.js. /login and /register are left out (they only redirect to "/"),
     and so are pages behind a login (/app, /tenant, /admin). -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${SITE}${u.loc}</loc>${u.lastmod ? `\n    <lastmod>${u.lastmod}</lastmod>` : ''}
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;
};

// ---------- checks + write ----------

const problems = [];
const seen = new Set();
for (const a of articles) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.slug)) problems.push(`${a.slug}: slug must be lowercase latin words joined by "-"`);
  if (seen.has(a.slug)) problems.push(`${a.slug}: duplicate slug`);
  seen.add(a.slug);
  if (!categories[a.category]) problems.push(`${a.slug}: unknown category "${a.category}"`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.published)) problems.push(`${a.slug}: published must be YYYY-MM-DD`);
  for (const f of ['title', 'description', 'excerpt', 'body']) if (!a[f]) problems.push(`${a.slug}: missing ${f}`);
  if (a.description && a.description.length > 170) problems.push(`${a.slug}: description is ${a.description.length} chars (Google shows ~155)`);
  if (/<h2(?![^>]*\bid=)/.test(a.body)) problems.push(`${a.slug}: every <h2> in body needs an id`);
}
for (const p of legalPages) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.updated)) problems.push(`${p.slug}.js: updated must be YYYY-MM-DD`);
  const ids = p.sections.map((s) => s.id);
  if (new Set(ids).size !== ids.length) problems.push(`${p.slug}.js: duplicate section id`);
}
if (problems.length) {
  console.error('seo/build.js: fix seo/articles.js / privacy.js / terms.js:\n  ' + problems.join('\n  '));
  process.exit(1);
}

const sorted = [...articles].sort((x, y) => (y.updated || y.published).localeCompare(x.updated || x.published));
const css = fs.readFileSync(path.join(__dirname, 'site.css'), 'utf8');
const ctx = { cssVersion: crypto.createHash('sha1').update(css).digest('hex').slice(0, 8), ga: gaId() };

// public/articles is fully generated: start clean, so a removed article leaves no page behind
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'site.css'), css);
fs.copyFileSync(path.join(ROOT, 'src', 'img', 'vaad-icon.svg'), path.join(OUT, 'vaad-icon.svg'));
fs.writeFileSync(path.join(OUT, 'index.html'), listPage(sorted, ctx));
for (const a of sorted) {
  fs.mkdirSync(path.join(OUT, a.slug), { recursive: true });
  fs.writeFileSync(path.join(OUT, a.slug, 'index.html'), articlePage(a, sorted, ctx));
}
for (const p of legalPages) {
  const dir = path.join(PUBLIC, p.slug);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), policyPage(p, ctx));
}
fs.writeFileSync(path.join(PUBLIC, 'sitemap.xml'), sitemap(sorted));

console.log(
  `seo/build.js: ${sorted.length} articles -> public/articles, ${legalPages.map((p) => p.slug).join(' + ')} -> public/<slug>, sitemap.xml${production ? (ctx.ga ? ` (Google Tag Manager / Analytics ${ctx.ga})` : ' (no REACT_APP_GA_ID: no analytics)') : ''}`
);
