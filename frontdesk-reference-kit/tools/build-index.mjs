// Pass 4: build index.html, the gallery of every extracted piece, grouped by our page plan.
// Usage: node build-index.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLAN = {
  '00-nav': ['Navigation', 'Guesty header: logo left, links center, soft pill button right.'],
  '01-hero': ['1. Hero', 'Guesty heroes. Tag pills, big calm headline, one button, product visual below or beside.'],
  '02-everything-in-one-place': ['2. Everything in one place', 'Hospitable "Syncs with" rotating list and channel tiles. Ours: Calls, Texts, Email, Listing inquiries.'],
  '03-core-features': ['3. Core features', 'Guesty tabbed features that advance on their own, plus the features grid.'],
  '04-choose-how-much-ai': ['4. Choose how much the assistant does', 'Guesty inbox cards and timeline, Hospitable Auto Reply, Suggest and Improve. Ours: Autopilot, Suggest, Improve.'],
  '05-property-knowledge': ['5. Property knowledge', 'Guesty numbered slider and Hospitable Knowledge Hub.'],
  '06-leasing': ['6. Leasing', 'DoorLoop Leasing Agent: hero, four product cards, why panel.'],
  '07-assistant-for-tenants': ['7. Assistant for tenants', 'DoorLoop AI agents: hero, "Your rules. Your record." cards, why panel.'],
  '08-business-phone': ['8. Business phone', 'DoorLoop business phone: hero, "answers itself" orbit, conversation cards, FAQ.'],
  '09-signs': ['9. Signs you need it', 'Guesty hover cards. Hover a card to see the picture and answer swap in.'],
  '10-why-choose': ['10. Why choose us', 'Guesty drawer. Click a row and the right side changes.'],
  '11-pricing': ['11. Pricing', 'Guesty pricing plans, included features, bundle offer, add-ons slider.'],
  '12-faq': ['12. FAQ', 'Guesty FAQ accordion.'],
  '13-footer': ['13. Footer', 'Guesty footer.'],
  'extra-guesty': ['Extras', 'Other Guesty blocks worth having on hand: stat banner, results row, reviews, resources.'],
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
let body = ''; let count = 0;
for (const g of fs.readdirSync(path.join(KIT, 'sections')).sort()) {
  const gd = path.join(KIT, 'sections', g); if (!fs.statSync(gd).isDirectory()) continue;
  const [title, note] = PLAN[g] || [g, ''];
  body += `<section><h2>${esc(title)}</h2><p class="note">${esc(note)}</p><div class="grid">`;
  for (const s of fs.readdirSync(gd).sort()) {
    const d = path.join(gd, s); if (!fs.existsSync(path.join(d, 'component.html'))) continue; count++;
    const src = JSON.parse(fs.readFileSync(path.join(d, 'source.json'), 'utf8'));
    const copy = fs.readFileSync(path.join(d, 'copy.md'), 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('<!--')).slice(0, 4).map((l) => l.replace(/^[#>*\-\s]+/, '')).join(' / ').replace(/\s*\u2014\s*/g, ', ').slice(0, 220);
    const rel = `sections/${g}/${s}`; const site = s.split('-')[0];
    const vid = fs.existsSync(path.join(d, 'behavior.webm')) ? `<a href="${rel}/behavior.webm">live video</a>` : '';
    body += `<article><a class="thumb" href="${rel}/component.html"><img loading="lazy" src="${rel}/standalone.jpg" alt=""></a><div class="meta"><span class="site ${site}">${site}</span><h3>${esc(s.replace(/^[a-z]+-?/, (m) => m).replace(/--/, ': '))}</h3><p>${esc(copy)}</p><div class="links"><a href="${rel}/component.html">open piece</a><a href="${rel}/copy.md">wording</a><a href="${rel}/tokens.json">colors and type</a><a href="${rel}/used.css">styles</a>${vid}<a href="${esc(src.url || '#')}">source page</a></div></div></article>`;
  }
  body += '</div></section>';
}
const html = `<!doctype html>
<!-- INTERNAL REFERENCE ONLY. Never deploy. See README.md -->
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Front Desk reference kit (internal)</title>
<style>
*{box-sizing:border-box}body{margin:0;font:15px/1.5 Inter,system-ui,sans-serif;color:#0D3349;background:#F6F7F8}
header{background:#0D3349;color:#fff;padding:28px 40px}header h1{margin:0 0 6px;font-size:26px}header p{margin:0;opacity:.85;max-width:900px}
.warn{background:#EF4444;color:#fff;padding:10px 40px;font-weight:600}
section{padding:28px 40px 8px}h2{margin:0;font-size:21px}.note{margin:4px 0 16px;color:#4b6475;max-width:900px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(400px,1fr));gap:18px}
article{background:#fff;border:1px solid #dfe5e9;border-radius:12px;overflow:hidden;display:flex;flex-direction:column}
.thumb{display:block;height:250px;overflow:hidden;background:#fff;border-bottom:1px solid #dfe5e9}.thumb img{width:100%;display:block}
.meta{padding:12px 14px 14px}.meta h3{margin:6px 0 4px;font-size:15px}.meta p{margin:0 0 10px;color:#4b6475;font-size:13px}
.site{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;padding:2px 8px;border-radius:99px;background:#e6eef2}
.site.guesty{background:#d6f0ea}.site.doorloop{background:#dfe6ff}.site.hospitable{background:#ffe1e6}
.links{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:13px}.links a{color:#0D3349}.links a:first-child{font-weight:700;color:#EF4444}
</style></head><body>
<div class="warn">Internal reference only. Borrowed code, wording and images. Never deployed, never merged, replaced before anything goes public.</div>
<header><h1>Front Desk reference kit</h1><p>${count} pieces pulled from Guesty, DoorLoop and Hospitable, grouped by our page plan. Click any picture to open the working piece. Hover, click tabs, open the FAQ rows and use the arrows: the interactions are re-created.</p></header>
${body}
</body></html>
`;
fs.writeFileSync(path.join(KIT, 'index.html'), html);
console.log('index.html written with', count, 'pieces');
