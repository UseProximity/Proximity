// Pass 3: serve the kit locally, open every component.html, save a render check (standalone.jpg)
// and write used.css: only the source CSS rules that match elements in that section.
// Usage: PW_CORE=... node verify-components.mjs [filter]
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_CORE);
const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const filter = process.argv[2] || '';
const MIME = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm' };
const server = http.createServer((req, res) => {
  const p = path.join(KIT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(KIT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[p.split('.').pop().toLowerCase()] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const dirs = [];
const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (f === 'component.html') dirs.push(d); } };
walk(path.join(KIT, 'sections'));
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
for (const d of dirs.filter((x) => x.includes(filter)).sort()) {
  const rel = path.relative(KIT, d).split(path.sep).join('/');
  const page = await ctx.newPage(); const failed = [];
  page.on('requestfailed', (r) => failed.push(r.url().slice(0, 100)));
  page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url().slice(0, 100)}`); });
  await page.goto(`http://127.0.0.1:${port}/${rel.split('/').map(encodeURIComponent).join('/')}/component.html`, { waitUntil: 'load' });
  await page.waitForTimeout(900);
  const used = await page.evaluate(() => {
    const body = document.body; const out = []; const keyframes = new Set(); const fams = new Set(); let total = 0;
    [...body.querySelectorAll('*')].forEach((e) => { const cs = getComputedStyle(e); cs.animationName.split(',').forEach((n) => n.trim() !== 'none' && keyframes.add(n.trim())); cs.fontFamily.split(',').forEach((f) => fams.add(f.trim().replace(/["']/g, ''))); });
    const strip = (sel) => sel.replace(/::?(hover|focus-visible|focus-within|focus|active|visited|before|after|placeholder|selection|first-letter|first-line|marker|backdrop)\b/g, '').trim() || '*';
    const test = (sel) => { try { return sel.split(',').some((s) => { const q = strip(s); return q && body.querySelector(q) || document.documentElement.matches(q) || body.matches(q); }); } catch { return false; } };
    const visit = (rules, wrap) => { for (const r of rules) { total++;
      if (r.type === 1) { if (test(r.selectorText)) { out.push(wrap(r.cssText)); const m = r.cssText.match(/animation(?:-name)?:\s*([^;]+)/g); if (m) m.forEach((x) => x.split(/[\s,:]+/).forEach((w) => keyframes.add(w))); } }
      else if (r.type === 4 || r.type === 12 || r.constructor.name === 'CSSLayerBlockRule' || r.constructor.name === 'CSSContainerRule') { const head = r.cssText.slice(0, r.cssText.indexOf('{')).trim(); visit(r.cssRules, (t) => wrap(`${head} { ${t} }`)); }
      else if (r.type === 7) { out.push({ kf: r.name, css: r.cssText }); }
      else if (r.type === 5) { const fam = (r.style.getPropertyValue('font-family') || '').replace(/["']/g, ''); if (fams.has(fam)) out.push(r.cssText); }
    } };
    for (const s of document.styleSheets) { if ((s.href || '').includes('_kit/')) continue; try { visit(s.cssRules, (t) => t); } catch (e) { out.push(`/* unreadable sheet ${s.href} */`); } }
    const css = out.filter((o) => typeof o === 'string' || keyframes.has(o.kf)).map((o) => (typeof o === 'string' ? o : o.css));
    return { css: css.join('\n'), total, kept: css.length, height: document.documentElement.scrollHeight };
  });
  fs.writeFileSync(path.join(d, 'used.css'), `/* Source CSS rules that match this section (${used.kept} of ${used.total}). Reference only. */\n${used.css}\n`);
  await page.screenshot({ path: path.join(d, 'standalone.jpg'), type: 'jpeg', quality: 70, fullPage: true }).catch(() => {});
  console.log(`${rel}: used ${used.kept}/${used.total} rules, h=${used.height}${failed.length ? ' | FAILED ' + [...new Set(failed)].slice(0, 4).join(' ; ') : ''}`);
  await page.close();
}
await browser.close(); server.close();
