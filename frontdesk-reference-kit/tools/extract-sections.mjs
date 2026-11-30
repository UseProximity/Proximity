// Pass 2: for one captured page, pull each listed section out into its own kit folder:
// structure.html, component.html (standalone, original CSS, scripts stripped), computed.json,
// tokens.json, motion.json, copy.md, assets.json, screenshot.jpg and behavior.webm.
// Usage: PW_CORE=... node extract-sections.mjs <slug>
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_CORE);
const slug = process.argv[2];
const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(KIT, 'tools/sections.json')))[slug];
const pageDir = path.join(KIT, 'pages', slug);
const urlmap = JSON.parse(fs.readFileSync(path.join(pageDir, 'urlmap.json')));
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const browser = await chromium.launch({ executablePath: CHROME, headless: true });

function track(page) {
  const pending = [];
  page.on('response', (r) => {
    const type = r.request().resourceType();
    if (!['stylesheet', 'font', 'image', 'media'].includes(type)) return;
    const u = r.url();
    if (urlmap[u] || u.startsWith('data:')) return;
    pending.push((async () => { try {
      if (r.status() >= 300) return; const body = await r.body(); if (body.length > 12 * 1024 * 1024) return;
      const h = crypto.createHash('sha1').update(u).digest('hex').slice(0, 10);
      let base = decodeURIComponent(new URL(u).pathname.split('/').pop() || 'file').replace(/[^A-Za-z0-9._-]/g, '_').slice(-70);
      if (!/\.[A-Za-z0-9]{2,5}$/.test(base)) base += { stylesheet: '.css', font: '.woff2', image: '.img' }[type] || '.bin';
      const rel = `assets/${h}-${base}`; fs.writeFileSync(path.join(pageDir, rel), body); urlmap[u] = { file: rel, type, bytes: body.length };
    } catch {} })());
  });
  return pending;
}
async function prep(page) {
  await page.goto(cfg.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
  for (const label of ['Accept All', 'Accept all', 'Accept', 'Allow all', 'Got it', 'I agree', 'OK']) {
    const b = page.getByRole('button', { name: label, exact: true }).first();
    if (await b.isVisible().catch(() => false)) { await b.click({ timeout: 2000 }).catch(() => {}); break; }
  }
  const H = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < H; y += 500) { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(160); }
  await page.waitForTimeout(800);
}
const RESOLVE = `(s) => { if (s.sel) return document.querySelector(s.sel); const all=[...document.querySelectorAll('p,span,div,h1,h2,h3,h4')].filter(e=>e.children.length===0 && e.textContent.trim()===s.text && e.getBoundingClientRect().width>0); const t=all[0]; if(!t) return null; let el=t.closest(s.closest)||t; return el; }`;

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: UA, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const pending = track(page);
await prep(page);
const blocks = await page.evaluate(() => [...document.querySelectorAll('main section[class], main > div > *')].slice(0, 60).map((e) => `${e.tagName}.${String(e.className).slice(0, 60)}`));
fs.writeFileSync(path.join(pageDir, 'blocks.txt'), [...new Set(blocks)].join('\n'));

// Rewritten local copies of every stylesheet (url() made local or absolute).
const cssDir = path.join(pageDir, 'css'); fs.mkdirSync(cssDir, { recursive: true });
const localFor = (abs, fromDir) => { const m = urlmap[abs]; return m && m.file ? path.relative(fromDir, path.join(pageDir, m.file)).split(path.sep).join('/') : null; };
const fixCss = (css, baseUrl, fromDir) => css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (all, q, u) => {
  if (u.startsWith('data:') || u.startsWith('#')) return all;
  let abs; try { abs = new URL(u, baseUrl).href; } catch { return all; }
  return `url("${localFor(abs, fromDir) || abs}")`;
});

const results = [];
for (const s of cfg.sections) {
  const out = path.join(KIT, 'sections', s.dir); fs.mkdirSync(out, { recursive: true });
  const handle = await page.evaluateHandle(`(${RESOLVE})(${JSON.stringify(s)})`);
  const el = handle.asElement();
  if (!el) { results.push(`${s.dir}: NOT FOUND`); continue; }
  await el.scrollIntoViewIfNeeded().catch(() => {});
  await page.evaluate((e) => { const r = e.getBoundingClientRect(); window.scrollTo(0, Math.max(0, r.top + scrollY - 90)); }, el);
  await page.waitForTimeout(1200);
  await Promise.all(pending);
  const data = await page.evaluate((root) => {
    const abs = (u) => { try { return new URL(u, location.href).href; } catch { return u; } };
    const PROPS = ['display','position','flex-direction','justify-content','align-items','gap','grid-template-columns','width','height','max-width','min-height','margin','padding','font-family','font-size','font-weight','line-height','letter-spacing','text-transform','text-align','color','background-color','background-image','border','border-radius','box-shadow','opacity','transform','transition','animation','overflow','z-index','object-fit','aspect-ratio','backdrop-filter','filter'];
    const rr = root.getBoundingClientRect();
    const els = [root, ...root.querySelectorAll('*')];
    const computed = []; const tok = { colors: {}, backgrounds: {}, fonts: {}, fontSizes: {}, radii: {}, shadows: {}, gaps: {}, paddings: {}, gradients: {} };
    const motion = []; const assets = new Set();
    const bump = (o, k) => { if (k && !/^(none|normal|0px|rgba\(0, 0, 0, 0\)|auto)$/.test(k)) o[k] = (o[k] || 0) + 1; };
    els.forEach((e, i) => {
      const cs = getComputedStyle(e); const r = e.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      const direct = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
      if (i < 700) { const st = {}; for (const p of PROPS) { const v = cs.getPropertyValue(p); if (v && !/^(none|normal|auto|0px|static|visible|rgba\(0, 0, 0, 0\)|all|start|row|1|0px none.*|matrix\(1, 0, 0, 1, 0, 0\))$/.test(v) && !(p === 'transition' && /^all 0s ease 0s$/.test(v)) && !(p === 'animation' && /^none 0s/.test(v))) st[p] = v; }
        computed.push({ i, tag: e.tagName.toLowerCase(), cls: typeof e.className === 'string' ? e.className : '', text: direct.slice(0, 80) || undefined, box: [Math.round(r.left - rr.left), Math.round(r.top - rr.top), Math.round(r.width), Math.round(r.height)], style: st }); }
      if (direct) { bump(tok.colors, cs.color); bump(tok.fonts, cs.fontFamily.split(',')[0].replace(/"/g, '') + ' / ' + cs.fontWeight); bump(tok.fontSizes, `${cs.fontSize} / ${cs.lineHeight} / ${cs.letterSpacing}`); }
      bump(tok.backgrounds, cs.backgroundColor); bump(tok.radii, cs.borderRadius); bump(tok.shadows, cs.boxShadow); bump(tok.gaps, cs.gap); bump(tok.paddings, cs.padding);
      if (cs.backgroundImage.includes('gradient')) bump(tok.gradients, cs.backgroundImage.slice(0, 200));
      const tr = cs.transition, an = cs.animationName;
      if ((tr && !/^all 0s ease 0s$/.test(tr) && !/^none/.test(tr)) || (an && an !== 'none') || e.hasAttribute('data-w-id') || e.hasAttribute('data-framer-appear-id'))
        motion.push({ tag: e.tagName.toLowerCase(), cls: (typeof e.className === 'string' ? e.className : '').slice(0, 90), transition: tr, animation: an !== 'none' ? cs.animation : undefined, willChange: cs.willChange !== 'auto' ? cs.willChange : undefined, wfId: e.getAttribute('data-w-id') || undefined, framerAppear: e.getAttribute('data-framer-appear-id') || undefined, inlineStyle: (e.getAttribute('style') || '').slice(0, 200) || undefined });
      for (const m of cs.backgroundImage.matchAll(/url\("?([^")]+)"?\)/g)) assets.add(abs(m[1]));
      if (e.tagName === 'IMG') assets.add(abs(e.currentSrc || e.src));
      if (e.tagName === 'VIDEO' || e.tagName === 'SOURCE') { if (e.currentSrc || e.src) assets.add(abs(e.currentSrc || e.src)); if (e.poster) assets.add(abs(e.poster)); }
    });
    // Standalone clone: the section inside shallow copies of its ancestors, with images pinned to what loaded.
    const clone = root.cloneNode(true);
    const liveImgs = [root, ...root.querySelectorAll('*')]; const cl = [clone, ...clone.querySelectorAll('*')];
    cl.forEach((c, i) => { const l = liveImgs[i];
      if (c.tagName === 'IMG') { const u = l.currentSrc || l.src; if (u) c.setAttribute('src', abs(u)); c.removeAttribute('srcset'); c.removeAttribute('sizes'); c.removeAttribute('loading'); }
      if (c.tagName === 'SOURCE' && c.parentElement && c.parentElement.tagName === 'PICTURE') c.remove();
      if (c.tagName === 'VIDEO') { const u = l.currentSrc || l.src; if (u) c.setAttribute('src', abs(u)); if (l.poster) c.setAttribute('poster', abs(l.poster)); c.setAttribute('muted', ''); c.setAttribute('playsinline', ''); }
      if (c.tagName === 'SOURCE' && c.getAttribute('src')) c.setAttribute('src', abs(c.getAttribute('src')));
      if (c.tagName === 'A' && c.getAttribute('href')) c.setAttribute('href', abs(c.getAttribute('href')));
      if (c.tagName === 'SCRIPT' || c.tagName === 'NOSCRIPT' || c.tagName === 'IFRAME') c.remove();
    });
    const structure = clone.outerHTML;
    let html = structure; let p = root.parentElement; const chain = [];
    while (p && p !== document.body) { const sh = p.cloneNode(false); sh.removeAttribute('hidden'); const o = sh.outerHTML; const cut = o.lastIndexOf('</'); html = o.slice(0, cut) + html + o.slice(cut); chain.unshift(`${p.tagName.toLowerCase()}.${String(p.className).slice(0, 60)}`); p = p.parentElement; }
    const attrs = (e) => [...e.attributes].filter((a) => !/^on/.test(a.name)).map((a) => `${a.name}="${a.value.replace(/"/g, '&quot;')}"`).join(' ');
    const sheets = [...document.querySelectorAll('link[rel~=stylesheet]')].map((l) => l.href);
    const inline = [...document.querySelectorAll('style')].map((st) => st.textContent).filter((t) => t && t.length < 3_000_000);
    const copy = []; const seen = new Set();
    root.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,a,button,span,div,label,summary,blockquote,figcaption').forEach((e) => {
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1); if (!own) return;
      const r = e.getBoundingClientRect(); if (r.width === 0) return;
      const t = e.innerText.trim().replace(/\s+/g, ' '); if (!t || seen.has(t)) return; seen.add(t);
      const tag = e.tagName.toLowerCase(); copy.push(/^h\d$/.test(tag) ? `${'#'.repeat(+tag[1])} ${t}` : (tag === 'a' || tag === 'button') ? `[${t}]` : t);
    });
    return { computed, tok, motion, assets: [...assets].filter((a) => !a.startsWith('data:')), structure, html, chain, sheets, inline, htmlAttrs: attrs(document.documentElement), bodyAttrs: attrs(document.body), copy, size: [Math.round(rr.width), Math.round(rr.height)] };
  }, el);
  await Promise.all(pending);
  const sortTok = (o) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 24));
  const tokens = Object.fromEntries(Object.entries(data.tok).map(([k, v]) => [k, sortTok(v)]));
  const fixHtml = (h) => h.replace(/(src|poster|href)="(https?:\/\/[^"]+)"/g, (all, a, u) => { const u2 = u.replace(/&amp;/g, '&'); const l = a === 'href' ? null : localFor(u2, out); return l ? `${a}="${l}"` : all; })
    .replace(/url\((&quot;|['"]?)(https?:\/\/[^'")&]+)\1\)/g, (all, q, u) => { const l = localFor(u, out); return l ? `url(${q}${l}${q})` : all; });
  const links = [];
  for (const href of data.sheets) { const m = urlmap[href]; if (!m || !m.file) { links.push(`<link rel="stylesheet" href="${href}">`); continue; }
    const name = path.basename(m.file); const dest = path.join(cssDir, name);
    if (!fs.existsSync(dest)) fs.writeFileSync(dest, fixCss(fs.readFileSync(path.join(pageDir, m.file), 'utf8'), href, cssDir));
    links.push(`<link rel="stylesheet" href="${path.relative(out, dest).split(path.sep).join('/')}">`); }
  const inlineName = path.join(cssDir, '_inline.css');
  if (!fs.existsSync(inlineName)) fs.writeFileSync(inlineName, data.inline.map((t, i) => `/* inline <style> #${i} */\n${fixCss(t, cfg.url, cssDir)}`).join('\n\n'));
  links.push(`<link rel="stylesheet" href="${path.relative(out, inlineName).split(path.sep).join('/')}">`);
  const kitRel = path.relative(out, path.join(KIT, '_kit')).split(path.sep).join('/');
  const doc = `<!doctype html>\n<!-- INTERNAL REFERENCE ONLY. Extracted from ${cfg.url}. Never deploy. See ../../README.md -->\n<html ${data.htmlAttrs}>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="robots" content="noindex,nofollow">\n<title>${s.dir}</title>\n${links.join('\n')}\n<link rel="stylesheet" href="${kitRel}/isolate.css">\n</head>\n<body ${data.bodyAttrs}>\n${fixHtml(data.html)}\n<script src="${kitRel}/behaviors.js"></script>\n</body>\n</html>\n`;
  fs.writeFileSync(path.join(out, 'component.html'), doc);
  fs.writeFileSync(path.join(out, 'structure.html'), fixHtml(data.structure).replace(/></g, '>\n<'));
  fs.writeFileSync(path.join(out, 'computed.json'), JSON.stringify(data.computed));
  fs.writeFileSync(path.join(out, 'tokens.json'), JSON.stringify(tokens, null, 1));
  fs.writeFileSync(path.join(out, 'motion.json'), JSON.stringify(data.motion, null, 1));
  fs.writeFileSync(path.join(out, 'copy.md'), `<!-- Their wording, verbatim. Reference only: rewrite before anything is public. Source: ${cfg.url} -->\n\n${data.copy.join('\n\n')}\n`);
  fs.writeFileSync(path.join(out, 'assets.json'), JSON.stringify(data.assets.map((a) => ({ url: a, local: urlmap[a]?.file ? `pages/${slug}/${urlmap[a].file}` : null })), null, 1));
  fs.writeFileSync(path.join(out, 'source.json'), JSON.stringify({ url: cfg.url, selector: s.sel || `text:${s.text} closest ${s.closest}`, ancestors: data.chain, size: data.size, capturedAt: new Date().toISOString() }, null, 1));
  await el.screenshot({ path: path.join(out, 'screenshot.jpg'), type: 'jpeg', quality: 82 }).catch(async () => { const b = await el.boundingBox(); if (b) await page.screenshot({ path: path.join(out, 'screenshot.jpg'), type: 'jpeg', quality: 82, clip: { x: b.x, y: b.y, width: b.width, height: Math.min(b.height, 4000) } }).catch(() => {}); });
  results.push(`${s.dir}: ok ${data.size.join('x')} els=${data.computed.length} motion=${data.motion.length} assets=${data.assets.length} copy=${data.copy.length}`);
}
fs.writeFileSync(path.join(pageDir, 'urlmap.json'), JSON.stringify(urlmap, null, 1));
await ctx.close();

// Behaviour recordings: one clip per section, from the live page.
for (const s of cfg.sections) {
  const out = path.join(KIT, 'sections', s.dir); if (!fs.existsSync(path.join(out, 'component.html'))) continue;
  const tmp = path.join(out, '_vid');
  const vctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: UA, recordVideo: { dir: tmp, size: { width: 1440, height: 900 } } });
  const vp = await vctx.newPage();
  try {
    await prep(vp);
    const el = (await vp.evaluateHandle(`(${RESOLVE})(${JSON.stringify(s)})`)).asElement();
    if (el) {
      const top = await vp.evaluate((e) => Math.max(0, e.getBoundingClientRect().top + scrollY), el);
      const h = await vp.evaluate((e) => e.getBoundingClientRect().height, el);
      await vp.evaluate((y) => window.scrollTo(0, Math.max(0, y - 900)), top); await vp.waitForTimeout(400);
      for (let y = Math.max(0, top - 900); y <= top - 80; y += 60) { await vp.evaluate((v) => window.scrollTo(0, v), y); await vp.waitForTimeout(45); }
      await vp.evaluate((y) => window.scrollTo(0, Math.max(0, y - 80)), top); await vp.waitForTimeout(1800);
      const targets = await vp.evaluate((root) => {
        const rr = root.getBoundingClientRect(); const area = rr.width * rr.height;
        const c = [...root.querySelectorAll("[role=tab],summary,[aria-expanded],[aria-controls],button,[class*='card' i],[class*='item' i],[class*='tab' i],[class*='drawer' i],[class*='accordion' i],[class*='faq' i] > *,li")]
          .filter((e) => { const r = e.getBoundingClientRect(); const a = r.width * r.height; return a > 5000 && a < area * 0.55 && r.top >= 0 && r.bottom <= innerHeight + 400; });
        const outer = c.filter((e) => !c.some((o) => o !== e && o.contains(e) && o.getBoundingClientRect().width * o.getBoundingClientRect().height < area * 0.3));
        return outer.slice(0, 8).map((e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 60), click: !e.closest('a[href]') && (e.matches('[role=tab],summary,[aria-expanded],[aria-controls]') || !!e.querySelector(':scope > [aria-expanded], :scope > summary')) }; });
      }, el);
      for (const t of targets) { if (t.y > 880 || t.y < 0) continue; await vp.mouse.move(t.x, t.y, { steps: 12 }); await vp.waitForTimeout(750); if (t.click) { await vp.mouse.click(t.x, t.y); await vp.waitForTimeout(900); } }
      await vp.mouse.move(5, 5); await vp.waitForTimeout(500);
      if (h > 900) { for (let y = top - 80; y <= top + h - 700; y += 50) { await vp.evaluate((v) => window.scrollTo(0, v), y); await vp.waitForTimeout(50); } await vp.waitForTimeout(800); }
      else await vp.waitForTimeout(2600);
    }
  } catch (e) { results.push(`${s.dir}: video error ${e.message.slice(0, 80)}`); }
  const video = vp.video(); await vctx.close();
  try { const p = await video.path(); fs.renameSync(p, path.join(out, 'behavior.webm')); fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
await browser.close();
console.log(results.join('\n'));
