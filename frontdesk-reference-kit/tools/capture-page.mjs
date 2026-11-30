// Pass 1: load one reference page, save its source, rendered DOM, every asset it loads,
// a full-page screenshot and an outline of its headings. Internal reference only.
// Usage: PW_CORE=/path/to/playwright-core node capture-page.mjs <slug> <url> <outDir>
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_CORE);
const [slug, url, outDir] = process.argv.slice(2);
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
fs.mkdirSync(path.join(outDir, 'assets'), { recursive: true });
const urlmap = {};
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: UA, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const pending = [];
let sourceHtml = null;
page.on('response', (r) => {
  const req = r.request();
  const type = req.resourceType();
  if (!['stylesheet', 'font', 'image', 'media', 'script', 'document', 'fetch', 'xhr', 'other'].includes(type)) return;
  pending.push((async () => {
    try {
      if (r.status() >= 300) return;
      const body = await r.body();
      const u = r.url();
      if (u.startsWith('data:')) return;
      if (type === 'document' && req.frame() === page.mainFrame() && sourceHtml === null) { sourceHtml = body.toString('utf8'); return; }
      if (['fetch', 'xhr', 'other'].includes(type) && !/\.(json|lottie|svg|woff2?|ttf|otf|mp4|webm|riv|png|jpe?g|webp|avif|gif|css|js)(\?|$)/i.test(u)) return;
      if (body.length > 12 * 1024 * 1024) { urlmap[u] = { skipped: 'over 12MB', bytes: body.length, type }; return; }
      const h = crypto.createHash('sha1').update(u).digest('hex').slice(0, 10);
      let base = decodeURIComponent(new URL(u).pathname.split('/').pop() || 'file').replace(/[^A-Za-z0-9._-]/g, '_').slice(-70);
      if (!/\.[A-Za-z0-9]{2,5}$/.test(base)) base += { stylesheet: '.css', script: '.js', font: '.woff2', image: '.img' }[type] || '.bin';
      const rel = `assets/${h}-${base}`;
      fs.writeFileSync(path.join(outDir, rel), body);
      urlmap[u] = { file: rel, type, bytes: body.length };
    } catch {}
  })());
});
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
// Dismiss cookie banners if a plain accept button exists.
for (const label of ['Accept All', 'Accept all', 'Accept', 'Allow all', 'Got it', 'I agree', 'OK']) {
  const b = page.getByRole('button', { name: label, exact: true }).first();
  if (await b.isVisible().catch(() => false)) { await b.click({ timeout: 2000 }).catch(() => {}); break; }
}
const height = async () => page.evaluate(() => document.documentElement.scrollHeight);
for (let y = 0; y < await height(); y += 500) { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(220); }
await page.waitForTimeout(1200);
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(800);
await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
await Promise.all(pending);
const info = await page.evaluate(() => {
  const pathOf = (el) => { const parts = []; while (el && el !== document.body) { const p = el.parentElement; if (!p) break; parts.unshift([...p.children].indexOf(el)); el = p; } return parts; };
  const vh = window.innerHeight;
  const rootOf = (h) => {
    let el = h.closest('section') || h;
    if (el === h) { while (el.parentElement && el.parentElement !== document.body && el.parentElement.tagName !== 'MAIN' && el.parentElement.getBoundingClientRect().height < vh * 2.2) el = el.parentElement; }
    return el;
  };
  const outline = [...document.querySelectorAll('h1,h2,h3')].filter((h) => h.innerText.trim() && h.getBoundingClientRect().height > 0).map((h) => {
    const r = rootOf(h); const b = r.getBoundingClientRect();
    return { tag: h.tagName, text: h.innerText.trim().replace(/\s+/g, ' ').slice(0, 140), y: Math.round(h.getBoundingClientRect().top + scrollY), root: { tag: r.tagName, cls: (r.className && r.className.baseVal === undefined ? r.className : '').toString().slice(0, 120), id: r.id, path: pathOf(r), top: Math.round(b.top + scrollY), h: Math.round(b.height) } };
  });
  const fonts = [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family} ${f.weight} ${f.style}`))];
  return {
    title: document.title, outline, fonts,
    generator: document.querySelector('meta[name=generator]')?.content || null,
    tech: { webflow: !!window.Webflow, wfSite: document.documentElement.getAttribute('data-wf-site'), next: !!window.__NEXT_DATA__ || !!document.querySelector('#__next'), nuxt: !!window.__NUXT__, astro: !!document.querySelector('astro-island'), gsap: !!window.gsap, scrollTrigger: !!window.ScrollTrigger, lottie: !!window.lottie || !!document.querySelector('lottie-player,dotlottie-player,[data-animation-type=lottie]'), swiper: !!window.Swiper || !!document.querySelector('.swiper'), jquery: !!window.jQuery, splide: !!document.querySelector('.splide'), rive: !!document.querySelector('canvas[data-rive]') },
    height: document.documentElement.scrollHeight,
  };
});
fs.writeFileSync(path.join(outDir, 'source.html'), sourceHtml || '');
fs.writeFileSync(path.join(outDir, 'rendered.html'), await page.content());
fs.writeFileSync(path.join(outDir, 'urlmap.json'), JSON.stringify(urlmap, null, 1));
fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify({ slug, url, capturedAt: new Date().toISOString(), ...info }, null, 1));
await page.screenshot({ path: path.join(outDir, 'full.jpg'), fullPage: true, type: 'jpeg', quality: 60 }).catch((e) => console.log('screenshot failed', e.message));
console.log(slug, 'ok', info.title, '| height', info.height, '| assets', Object.keys(urlmap).length, '| tech', JSON.stringify(info.tech));
await browser.close();
