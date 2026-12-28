#!/usr/bin/env node
// Puts the landing page's content into build/index.html as plain HTML. Runs after `npm run build` (package.json).
//
// The page is drawn by React, so without this the server sends an empty <div id="root">: AI tools, and search engines
// that do not run JavaScript, see only the title. The content comes from landingContent.js, same as LandingPage.jsx.
// With JavaScript on, this copy is never shown (the same index.html also opens the app itself) and React replaces it.

const fs = require('fs');
const path = require('path');
const { texts, plans, faqs, FAQ_JSON_LD, features, tenantPoints, securityPoints, installGuides } = require('../src/Pages/LandingPage/landingContent');

const FILE = path.resolve(__dirname, '..', process.env.BUILD_PATH || 'build', 'index.html');

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const list = (items) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
const titled = (items) => items.map((i) => `<h3>${esc(i.title)}</h3><p>${esc(i.text)}</p>`).join('');

const home = `<div id="static-home" dir="rtl">
<header><p>וועד AI - ניהול ועד בית חכם</p>
<nav aria-label="ניווט ראשי">${list([
  '<a href="/articles/">מדריכים ומאמרים</a>',
  '<a href="/#/login">התחברות</a>',
  '<a href="/#/register">הקמת בניין בחינם</a>',
])}</nav></header>
<main>
<p>${esc(texts.badge)}</p>
<h1>${esc(texts.title)}</h1>
<p>${esc(texts.lead)}</p>
<section><h2>${esc(texts.featuresTitle)}</h2><p>${esc(texts.featuresLead)}</p>${titled(features)}</section>
<section><h2>${esc(texts.tenantTitle)}</h2>${list(tenantPoints.map((p) => esc(p.text)))}</section>
<section><h2>${esc(texts.securityTitle)}</h2>${titled(securityPoints)}</section>
<section><h2>${esc(texts.pricingTitle)}</h2><p>${esc(texts.pricingLead)}</p>
${plans.map((p) => `<h3>${esc(p.name)} (${esc(p.size)}): ${p.price} ₪ לחודש</h3><p>${esc(p.description)}</p>${list(p.points.map(esc))}`).join('\n')}
<p>${esc(texts.pricingNote)}</p></section>
<section><h2>שאלות נפוצות</h2><p>${esc(texts.faqLead)}</p>
${faqs.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('\n')}</section>
<section><h2>${esc(texts.installTitle)}</h2>
${installGuides.map((g) => `<h3>${esc(g.name)}</h3><ol>${g.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`).join('\n')}</section>
</main>
<footer>${list(['<a href="/privacy/">מדיניות פרטיות</a>', '<a href="/terms/">תנאי שימוש</a>'])}</footer>
</div>`;

// LandingPage.jsx replaces the JSON-LD by its id, so it is never there twice
const head = `<script>document.documentElement.classList.add('js')</script><style>.js #static-home{display:none}</style>` +
  `<script type="application/ld+json" id="faq-jsonld">${JSON.stringify(FAQ_JSON_LD).replace(/</g, '\\u003c')}</script></head>`;

let html = fs.readFileSync(FILE, 'utf8');
const put = (from, to) => {
  if (html.split(from).length !== 2) {
    console.error(`seo/home.js: expected exactly one ${from} in ${FILE}`);
    process.exit(1);
  }
  html = html.replace(from, () => to);
};
put('</head>', head);
put('<div id="root"></div>', `<div id="root">${home}</div>`);
put('You need to enable JavaScript to run this app.', 'לכניסה למערכת יש להפעיל JavaScript בדפדפן.');
fs.writeFileSync(FILE, html);
console.log(`seo/home.js: landing page content -> ${FILE}`);
