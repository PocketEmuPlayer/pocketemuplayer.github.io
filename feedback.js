/* feedback.js — "Report an issue or request" (route `feedback`).
 * A message box that goes straight to the developer through Netlify Forms (the hidden <form name="feedback"> in
 * index.html lets Netlify detect the form at deploy time; this page posts the same fields with fetch). Optional email
 * for a reply. Nothing else is sent: no save file, no Pokémon, only the page and game the person was on if they tick
 * the box.
 */
(() => {
 'use strict';
 if (typeof Views === 'undefined' || typeof UI === 'undefined') return;
 const routes = globalThis.PxRoutes;
 const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const toast = (m, bad) => { try { UI.toast(m, bad); } catch {} };
 const ui = { msg: '', email: '', kind: 'issue', context: true, busy: false, sent: false, from: '' };
 const where = () => {
  let game = '';
  try { if (globalThis.Gen3Editor && Gen3Editor.active) game = Gen3Editor.label; else if (globalThis.ClassicEditor && ClassicEditor.active) game = ClassicEditor._test.view().game; else if (typeof state !== 'undefined' && state) game = 'Pokémon Unbound'; } catch {}
  return `${ui.from || 'home'}${game ? ' · ' + game : ''}`;
 };
 if (routes) routes.feedback = { name: 'Report or request', group: 'Advanced', desc: 'Send a problem or an idea straight to the developer.', mode: 'Contact', icon: 'spark', steps: [['Write it down', 'What happened, or what you’d like.'], ['Email (optional)', 'Only if you want a reply.'], ['Send', 'Check back in a while.']], related: ['savehelp'] };
 Views.feedback = function () {
  let hero = ''; try { hero = pageHero('feedback', 'Report or request', 'Send a problem or an idea straight to the developer.'); } catch {}
  if (ui.sent) return `${hero}<div class="card fb-card"><h3>Thanks, it’s sent.</h3><p>Check back in a bit of time: it will likely have been taken care of.${ui.email ? ' You’ll get a reply at the email you left.' : ''}</p><div class="row"><button class="btn" type="button" onclick="FeedbackPage.again()">Send another</button><button class="btn primary" type="button" onclick="UI.go('overview')">Back to the site</button></div></div>`;
  return `${hero}<div class="card fb-card">
   <p class="fb-note">Report an issue or request directly to the developer, here. I do read everything from my community: check back in a bit of time and I will likely have taken care of it. Leave an email if you want a response.</p>
   <div class="row g3-inline" role="radiogroup" aria-label="What is it?">${[['issue', 'Something’s wrong'], ['request', 'An idea or request']].map(([k, t]) => `<label><input type="radio" name="fb-kind" ${ui.kind === k ? 'checked' : ''} onchange="FeedbackPage.set('kind','${k}')"> ${t}</label>`).join('')}</div>
   <label class="fb-field">Message<textarea id="fbMsg" rows="7" maxlength="5000" placeholder="${ui.kind === 'issue' ? 'What happened, and what did you expect? Which game?' : 'What would you like the site to do?'}" oninput="FeedbackPage.set('msg', this.value)">${E(ui.msg)}</textarea></label>
   <label class="fb-field">Email <small class="muted-note">(optional, only for a reply)</small><input id="fbEmail" type="email" autocomplete="email" maxlength="200" value="${E(ui.email)}" oninput="FeedbackPage.set('email', this.value)" placeholder="you@example.com"></label>
   <label class="fb-check"><input type="checkbox" ${ui.context ? 'checked' : ''} onchange="FeedbackPage.set('context', this.checked)"> Include which page and game I was on (${E(where())})</label>
   <p class="muted-note">Your save file is never sent.</p>
   <div class="row"><button class="btn primary" type="button" onclick="FeedbackPage.send()" ${ui.busy ? 'disabled' : ''}>${ui.busy ? 'Sending…' : 'Send'}</button></div></div>`;
 };
 globalThis.FeedbackPage = Object.freeze({
  set(k, v) { ui[k] = v; if (k === 'kind' || k === 'context') UI.render(); },
  again() { ui.sent = false; ui.msg = ''; UI.render(); },
  async send() {
   const msg = String(ui.msg || '').trim(), email = String(ui.email || '').trim();
   if (msg.length < 3) return toast('Write a message first.', true);
   if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast('That email doesn’t look right. Leave it empty if you don’t want a reply.', true);
   ui.busy = true; UI.render();
   try {
    const body = new URLSearchParams({ 'form-name': 'feedback', kind: ui.kind, message: msg, email, context: ui.context ? where() : '', 'bot-field': '' });
    const r = await fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() });
    if (!r.ok) throw new Error(String(r.status));
    ui.sent = true; ui.msg = '';
   } catch { toast('It couldn’t be sent right now. Check your connection and try again in a moment; your message is still here.', true); }
   ui.busy = false; UI.render();
  }
 });
 // Remember where the person came from, so "which page" means the page before this one.
 const go = UI.go.bind(UI);
 UI.go = function (id, ...a) { try { if (id === 'feedback' && document.body.dataset.route && document.body.dataset.route !== 'feedback') ui.from = document.body.dataset.route; } catch {} return go(id, ...a); };
 const st = document.createElement('style');
 st.textContent = '.fb-card{max-width:720px}.fb-note{font-size:15px;line-height:1.5}.fb-field{display:block;margin:12px 0}.fb-field textarea,.fb-field input{display:block;width:100%;box-sizing:border-box;margin-top:4px}.fb-check{display:block;margin:8px 0;font-size:13px}';
 document.head.appendChild(st);
})();
