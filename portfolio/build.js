// Builds one self-contained HTML file per portfolio page for Google Sites "Embed code".
// Usage: node portfolio/build.js
// Output: portfolio/dist/<page>.html (paste these) and portfolio/preview.html (local check).
'use strict';
const fs = require('fs');
const path = require('path');

// Your published Google Site address, e.g. 'https://sites.google.com/view/sujay-web-technology'.
// Leave empty to hide the in-page chapter links (Google Sites' own menu still works).
const SITE_URL = 'https://sites.google.com/kletech.ac.in/717-wt';

// Embed heights (px) to set in Google Sites, measured at desktop width and on a phone.
const HEIGHTS = {
  '01-home.html': { desktop: 2630, mobile: 4210 },
  '02-about-me.html': { desktop: 2760, mobile: 4100 },
  '03-html.html': { desktop: 3530, mobile: 5610 },
  '04-css.html': { desktop: 3420, mobile: 5410 },
  '05-javascript.html': { desktop: 3290, mobile: 5660 },
  '06-node-express.html': { desktop: 4090, mobile: 6360 },
  '07-mongodb.html': { desktop: 3550, mobile: 7120 },
  '08-project.html': { desktop: 7000, mobile: 11770 },
  '09-learning-outcomes.html': { desktop: 3350, mobile: 6300 },
  '10-conclusion.html': { desktop: 2500, mobile: 3660 },
};

const root = __dirname;
const src = (p) => path.join(root, 'src', p);
const css = fs.readFileSync(src('base.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, '\n');
const js = fs.readFileSync(src('base.js'), 'utf8');
const FONTS = 'https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@1&family=JetBrains+Mono:wght@400;500&family=Onest:wght@400;500;600&display=swap';

// Shorthands used inside page files:
//   <bg a="#hex" b="#hex"/>                 drifting colour orbs
//   <win file="app.js" lang="js">code</win>  code window with copy button (code HTML-escaped)
//   <next page="slug" title="Text"/>         next-chapter link plus footer
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const FOOT = '<footer class="foot"><span>Sujay R Dhang · 01fe25bcs441 · KLE Technological University</span><span>Web Technology · 26ECS204</span></footer>';
let winId = 0;
function expand(html) {
  return html
    .replace(/<bg a="([^"]+)" b="([^"]+)"\/>/g, (m, a, b) => `<div class="bg" aria-hidden="true">
  <span class="orb" style="--c:${a};--s:600px;--o:.4;top:-220px;left:-180px"></span>
  <span class="orb" style="--c:${b};--s:540px;--o:.34;top:180px;right:-220px;--t:32s"></span>
  <span class="orb" style="--c:${a};--s:480px;--o:.2;top:48%;left:20%;--t:30s"></span>
  <span class="orb" style="--c:${b};--s:520px;--o:.22;bottom:-200px;right:8%;--t:28s"></span>
</div>`)
    .replace(/<win file="([^"]+)" lang="([^"]+)">\n?([\s\S]*?)<\/win>/g, (m, file, lang, code) => {
      const id = 'code' + (++winId);
      return `<figure class="win" data-reveal style="margin:0"><div class="win-bar"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="win-file">${file}</span><button class="copy" type="button" data-copy="${id}">Copy</button></div><pre><code id="${id}" data-lang="${lang}">${code.replace(/\s+$/, '')}</code></pre></figure>`;
    })
    .replace(/<next page="([^"]+)" title="([^"]+)"\/>/g, (m, page, title) => `<a class="next" data-page="${page}" href="#" aria-label="Next chapter: ${title.replace(/<[^>]+>/g, '')}">
  <div><span class="kicker">Next chapter</span><p class="h2">${title}</p></div>
  <span class="arrow">${ARROW}</span>
</a>
${FOOT}`)
    .replace(/<end\/>/g, FOOT)
    .replace(/\{\{asset:([a-z0-9.-]+)\}\}/g, (m, f) => 'data:image/' + path.extname(f).slice(1) + ';base64,' + fs.readFileSync(src('assets/' + f)).toString('base64'));
}

const pagesDir = src('pages');
const dist = path.join(root, 'dist');
fs.mkdirSync(dist, { recursive: true });

const pages = fs.readdirSync(pagesDir).filter((f) => f.endsWith('.html')).sort();
const built = pages.map((file) => {
  const raw = fs.readFileSync(path.join(pagesDir, file), 'utf8');
  const titleMatch = raw.match(/<!--title:\s*(.*?)-->/);
  const title = titleMatch ? titleMatch[1] : file;
  const styleMatch = raw.match(/<style>([\s\S]*?)<\/style>/);
  const pageCss = styleMatch ? styleMatch[1].trim() : '';
  const body = expand(raw.replace(/<!--title:.*?-->/, '').replace(/<style>[\s\S]*?<\/style>/, '').trim());
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<style>
${css}
${pageCss}
</style>
</head>
<body>
<script>window.PORTFOLIO = { SITE_URL: ${JSON.stringify(SITE_URL)} };</script>
${body}
<script>
${js}
</script>
</body>
</html>
`;
  fs.writeFileSync(path.join(dist, file), html);
  return { file, title, kb: (Buffer.byteLength(html) / 1024).toFixed(1) };
});

// Preview: every page inside a fixed-height iframe on one scrolling parent page, like Google Sites.
const frames = built.map((p) => {
  const h = HEIGHTS[p.file] || { desktop: 2400, mobile: 4200 };
  return `<section><p class="lbl">${p.file} · set height ${h.desktop}px (desktop)</p>
<iframe src="dist/${p.file}" title="${p.title}" style="--hd:${h.desktop}px;--hm:${h.mobile}px"></iframe></section>`;
}).join('\n');
fs.writeFileSync(path.join(root, 'preview.html'), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Portfolio preview</title>
<style>body{margin:0;background:#06070b;font:13px system-ui;color:#888}.lbl{margin:0;padding:8px 16px}
iframe{display:block;width:100%;border:0;height:var(--hd)}@media(max-width:680px){iframe{height:var(--hm)}}</style>
</head><body>${frames}</body></html>`);

built.forEach((p) => process.stdout.write(`${p.file}  ${p.kb} KB\n`));
