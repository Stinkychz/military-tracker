// Writes a content stamp for every page file into site/index.html, so a browser never mixes an old cached file with a new one.
// Run after any edit in site/js, site/social, site/estimates or site/app.css: node tools/stamp.mjs   (add --check to only report)
import fs from 'node:fs'; import {createHash} from 'node:crypto';
const root = new URL('../site/', import.meta.url), read = f => fs.readFileSync(new URL(f, root), 'utf8');
const js = ['js/', 'social/', 'estimates/'].flatMap(d => fs.readdirSync(new URL(d, root)).filter(f => /(?<!test)\.m?js$/.test(f)).sort().map(f => d + f));
// These load after the first map, so they are not fetched early.
const LATER = ['models', 'models-layer', 'trails', 'war-layer', 'war-view'].map(f => `js/${f}.js`);
const stamp = f => `${f}?v=${createHash('sha256').update(read(f)).digest('hex').slice(0, 10)}`;
const map = JSON.stringify({imports: Object.fromEntries(js.map(f => ['./' + f, './' + stamp(f)]))});
const old = read('index.html');
const next = old.replace(/<script type="importmap">.*?<\/script>/s, `<script type="importmap">${map}</script>`).replace(/app\.css(\?v=\w+)?"/, stamp('app.css') + '"').replace(/src="(js\/(?:app|first-globe)\.js)(\?v=\w+)?"/g, (m, f) => `src="${stamp(f)}"`)
  .replace(/vendor\/[\w.-]+\.(js|css)(\?v=\w+)?(?=")/g, m => stamp(m.split('?')[0]))
  // Names every script the page starts with, so the browser fetches them together instead of finding them one inside another.
  .replace(/<!--early-->.*?<!--\/early-->/s, `<!--early-->${js.filter(f => !f.startsWith('social/') && !LATER.includes(f)).map(f => `<link rel="modulepreload" href="${stamp(f)}">`).join('')}<!--/early-->`);
if (process.argv.includes('--check')) { if (next !== old) { console.error('Page files changed. Run: node tools/stamp.mjs'); process.exit(1); } }
else fs.writeFileSync(new URL('index.html', root), next);
