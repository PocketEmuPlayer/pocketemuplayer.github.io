/* Donations instead of paid plans.
 * The site never charges for features: Pokémon creation is free and unlimited.
 * A "Support this project" button links to your donation page. Paste its address below.
 * Until a valid https address is set, no support button is shown anywhere.
 *
 *   Ko-fi:          https://ko-fi.com/yourname
 *   Stripe link:    https://buy.stripe.com/xxxxxxxx   (Stripe Dashboard → Payment Links)
 *   Buy Me a Coffee https://buymeacoffee.com/yourname
 */
const SUPPORT_CONFIG = {
  url: 'https://buy.stripe.com/6oUdRa8PI9UV0qY9S72go02', // donation page (Stripe Payment Link)
 label: 'Support this project'
};

(() => {
 'use strict';
 const doc = document;
 const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const url = (() => { try { const u = new URL(SUPPORT_CONFIG.url); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; } })();
 const label = SUPPORT_CONFIG.label || 'Support this project';
 const link = cls => `<a class="btn ${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;

 function decorate() {
  const host = doc.getElementById('main');
  if (!host) return;
  // Footer on every page.
  const foot = host.querySelector('.px-footer');
  if (url && foot && !foot.querySelector('.sup-foot')) {
   const s = doc.createElement('div');
   s.className = 'sup-foot';
   s.innerHTML = `<span>Free to use. Optional support keeps it going.</span>${link('')}`;
   foot.appendChild(s);
  }
 }

 const host = doc.getElementById('main');
 let q = false;
 if (host) new MutationObserver(() => { if (q) return; q = true; requestAnimationFrame(() => { q = false; decorate(); }); }).observe(host, { childList: true, subtree: true });
 globalThis.SiteSupport = Object.freeze({ url, label, refresh: decorate });
 decorate();
})();
