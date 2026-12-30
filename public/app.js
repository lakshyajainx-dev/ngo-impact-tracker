// Everything works without this file. It adds the offline outbox, live counting and small conveniences.
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const user = document.body.dataset.user, KEY = `outbox:${user}`;
const box = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? []; } catch { return []; } };
const keep = (xs) => localStorage.setItem(KEY, JSON.stringify(xs));

for (const f of $$('form[data-auto]')) f.addEventListener('change', () => f.requestSubmit());
document.addEventListener('submit', (e) => { const q = e.target.dataset.ask; if (q && !confirm(q)) e.preventDefault(); });
document.addEventListener('click', async (e) => {
  if (e.target.closest('[data-print]')) print();
  const c = e.target.closest('[data-copy]');
  if (c) { const i = document.getElementById(c.dataset.copy); i.select(); try { await navigator.clipboard.writeText(i.value); c.textContent = 'Copied'; } catch { c.textContent = 'Press copy on your keyboard'; } }
});

const file = $('#import input[type=file]');
file?.addEventListener('change', async () => { if (file.files[0]) $('#f-csv').value = await file.files[0].text(); });

// ----- Log form -----
const log = $('#log');
if (log) {
  const prog = $('#f-programme'), reg = $('#register'), reached = $('#f-reached'), method = $('#f-method'), label = $('label[for=f-reached]');
  const ticks = () => $$('input[name=present]:checked', log).length;
  const sync = () => {
    const o = prog.selectedOptions[0], teaching = o.dataset.kind === 'teaching';
    if (reg) reg.hidden = !teaching;
    label.textContent = teaching ? 'Children who came' : `Number of ${o.dataset.unit} reached`;
    const n = teaching ? ticks() : 0;
    reached.readOnly = n > 0;
    if (n) { reached.value = n; method.value = 'register'; } else if (method.value === 'register') { method.value = 'headcount'; reached.value = ''; }
  };
  prog.addEventListener('change', sync); reg?.addEventListener('change', sync); sync();
  if ('new' in log.dataset) {
    if (!$('.err', log)) log.elements.id.value = crypto.randomUUID();
    log.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = new URLSearchParams(new FormData(log)).toString(), btn = $('button', log); btn.disabled = true;
      try {
        const r = await send(body);
        if (r.status === 422 || r.status === 401) { log.submit(); return; } // the server page shows what to fix
        if (!r.ok) throw new Error('server');
        location.href = '/activities';
      } catch {
        keep([...box(), body]); btn.disabled = false; log.reset(); log.elements.id.value = crypto.randomUUID(); sync(); banner(); scrollTo(0, 0);
      }
    });
  }
}
const send = (body) => fetch('/log', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body });

// ----- Entries saved on this phone while there was no signal -----
function banner(problem) {
  const n = box().length, el = $('#outbox'); el.hidden = !n && !problem;
  el.textContent = problem || (n ? `${n} ${n === 1 ? 'entry is' : 'entries are'} saved on this phone and will send when you are back online.` : '');
}
let busy = false;
async function flush() {
  if (busy || !user || !navigator.onLine) return; busy = true;
  const failed = []; let sent = 0, problem = '';
  try {
    for (const body of box()) {
      const r = await send(body);
      if (r.ok) { sent += 1; keep(box().filter((b) => b !== body)); }
      else if (r.status === 401) { problem = 'Sign in again to send the entries saved on this phone.'; break; }
      else if (r.status === 422) failed.push(Object.values((await r.json()).errors)[0]);
    }
  } catch { /* still offline; try again later */ }
  busy = false;
  if (failed.length) problem = `${failed.length} saved ${failed.length === 1 ? 'entry needs' : 'entries need'} fixing: ${failed[0]}`;
  banner(problem);
  if (sent && !problem) { const el = $('#outbox'); el.hidden = false; el.textContent = `${sent} saved ${sent === 1 ? 'entry' : 'entries'} sent.`; }
}
if (user) { banner(); flush(); addEventListener('online', flush); }
if ('serviceWorker' in navigator) {
  if (new URLSearchParams(location.search).has('out')) caches?.delete('pages');
  if (user) navigator.serviceWorker.register('/sw.js').then(() => { if (location.pathname !== '/log') fetch('/log').catch(() => {}); }).catch(() => {});
}
