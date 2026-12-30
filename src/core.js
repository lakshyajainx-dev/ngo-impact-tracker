// Shared engine: safe HTML, routing, sessions, sign-in limits. No framework.
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);

// ---------- HTML ----------
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ENT[c]);
const show = (v) => v instanceof Safe ? v.s : Array.isArray(v) ? v.map(show).join('') : v == null || v === false || v === true ? '' : esc(v);
/** Every value put in a page goes through here, so typed text can never become code. */
export const html = (parts, ...vals) => new Safe(parts.reduce((out, p, i) => out + show(vals[i - 1]) + p));
export const raw = (s) => new Safe(s);

// ---------- Errors people can act on ----------
export class Stop extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
/** Form problems: { field: message }. The form is shown again with what the person typed. */
export class Invalid extends Error { constructor(errors) { super(Object.values(errors)[0]); this.errors = errors; } }

// ---------- Tokens and passwords ----------
export const sha = (s) => createHash('sha256').update(s).digest('hex');
export const token = (n = 24) => randomBytes(n).toString('base64url');
export const same = (a, b) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
export async function hashPassword(pw) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${(await scrypt(pw, salt, 64)).toString('base64')}`;
}
export async function checkPassword(pw, stored) {
  const [, salt, hash] = (stored ?? '').split('$');
  // Do the same work when there is no account, so timing does not reveal who has one.
  if (!hash) { await scrypt(pw, randomBytes(16), 64); return false; }
  const want = Buffer.from(hash, 'base64');
  return timingSafeEqual(want, await scrypt(pw, Buffer.from(salt, 'base64'), want.length));
}
/** An email address or a mobile number; Indian numbers are stored with 91. */
export function cleanLogin(text) {
  const s = String(text ?? '').trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return s.slice(0, 120);
  return cleanPhone(s);
}
export function cleanPhone(text) {
  let d = String(text ?? '').replace(/[\s()+-]/g, '');
  if (!/^\d+$/.test(d)) return null;
  d = d.replace(/^0+/, '');
  if (d.length === 10 && /^[6-9]/.test(d)) return `91${d}`;
  return d.length >= 11 && d.length <= 15 ? d : null;
}
export const showPhone = (p) => p && /^91\d{10}$/.test(p) ? `${p.slice(2, 7)} ${p.slice(7)}` : p ? `+${p}` : '';
export const checkNewPassword = (pw) => String(pw ?? '').length >= 10 ? null : 'Use at least 10 characters.';

// ---------- Dates, always in Indian time ----------
export const today = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
export const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const day = (iso) => iso ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`)) : '';
export const when = (d) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(d));
export const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && !Number.isNaN(+new Date(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
export const isId = (s) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s ?? '');
export const num = (n) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 1 });
export const rupees = (n) => `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: n % 1 ? 2 : 0 })}`;
export const plural = (n, one, many = `${one}s`) => `${num(n)} ${Number(n) === 1 ? one : many}`;
export const text = (v, max = 200) => String(v ?? '').trim().slice(0, max);
export const list = (v) => v == null || v === '' ? [] : Array.isArray(v) ? v : [v];

// ---------- Sign-in limits ----------
export async function limited(db, key, max, minutes = 15) {
  const { n } = await db.one(`select count(*)::int n from attempts where key=$1 and at > now() - make_interval(mins => $2)`, [key, minutes]);
  return n >= max;
}
export async function attempt(db, ...keys) {
  for (const k of keys) await db.q('insert into attempts(key) values($1)', [k]);
  await db.q(`delete from attempts where at < now() - interval '1 day'`);
}

// ---------- App ----------
export function createApp({ db, loadUser, errorPage, sessionDays = 30 }) {
  const routes = [];
  const add = (method) => (path, ...fns) => {
    const names = [];
    const re = new RegExp(`^${path.replace(/:(\w+)/g, (_, n) => { names.push(n); return '([^/]+)'; })}$`);
    routes.push({ method, re, names, fns });
  };
  const app = { get: add('GET'), post: add('POST') };

  app.handle = async (req, res) => {
    const https = (req.headers['x-forwarded-proto'] ?? '').startsWith('https');
    const url = new URL(req.url, `${https ? 'https' : 'http'}://${req.headers.host}`);
    const cookies = Object.fromEntries((req.headers.cookie ?? '').split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
    const name = https ? '__Host-s' : 's';
    const out = [];
    const cookie = (k, v, age) => out.push(`${k}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${https ? '; Secure' : ''}`);
    const c = {
      req, url, db, params: {}, body: {}, q: Object.fromEntries(url.searchParams), form: null, user: null,
      origin: url.origin, path: url.pathname,
      ip: String(req.headers['x-real-ip'] ?? req.headers['x-forwarded-for'] ?? 'local').split(',')[0].trim(),
      json: (req.headers.accept ?? '').includes('application/json'),
      flash: cookies.flash ? decodeURIComponent(cookies.flash) : '',
      go: (to, message) => { if (message) cookie('flash', encodeURIComponent(message), 60); return { to }; },
      async signIn(userId, days = sessionDays) {
        const t = token(32);
        await db.q(`insert into sessions(id,user_id,expires_at) values($1,$2,now()+make_interval(days=>$3))`, [sha(t), userId, days]);
        await db.q('delete from sessions where expires_at < now()');
        cookie(name, t, days * 86400);
      },
      async signOut() { if (cookies[name]) await db.q('delete from sessions where id=$1', [sha(cookies[name])]); cookie(name, '', 0); },
    };
    const send = (status, body, type = 'text/html; charset=utf-8', extra = {}) => {
      if (c.flash && type.startsWith('text/html')) cookie('flash', '', 0);
      if (out.length) res.setHeader('Set-Cookie', out);
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...extra });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    const reply = (r, status = 200) => {
      if (r?.to) return send(303, '', 'text/plain', { Location: r.to });
      if (r?.json) return send(r.status ?? status, JSON.stringify(r.json), 'application/json');
      if (r?.file) return send(200, r.file, r.type, { 'Content-Disposition': `attachment; filename="${r.name}"` });
      return send(r?.status ?? status, String(r?.page ?? r));
    };
    let route;
    try {
      const method = req.method === 'HEAD' ? 'GET' : req.method;
      route = routes.find((r) => r.method === method && r.re.test(url.pathname));
      if (cookies[name]) c.user = await loadUser(c, sha(cookies[name]));
      if (!route) throw new Stop('This page does not exist.', 404);
      url.pathname.match(route.re).slice(1).forEach((v, i) => { c.params[route.names[i]] = decodeURIComponent(v); });
      if (method === 'POST') {
        // Only this site's own pages may send changes.
        if (req.headers.origin !== url.origin) throw new Stop('This request did not come from this site. Reload the page and try again.', 403);
        c.body = await readBody(req);
      }
      for (const fn of route.fns) { const r = await fn(c); if (r !== undefined) return reply(r); }
    } catch (e) {
      if (e instanceof Invalid) {
        if (c.json) return reply({ json: { errors: e.errors }, status: 422 });
        c.form = { values: c.body, errors: e.errors };
        const back = route.fns.at(-1).back;
        if (back) { try { return reply(await back(c), 422); } catch (e2) { e = e2; } }
      }
      const status = e.status ?? (e instanceof Invalid ? 422 : 500);
      if (status === 500) console.error(`${req.method} ${route?.re ?? 'unknown'}`, e.code ?? '', e.message);
      const message = status === 500 ? 'Something went wrong on our side. Nothing was lost; try again in a minute.' : e.message;
      if (c.json) return reply({ json: { error: message }, status });
      try { return reply(errorPage(c, status, message), status); } catch { return send(status, esc(message)); }
    }
  };
  return app;
}
/** Attach the page to show again when a form has problems. */
export const form = (back, fn) => { fn.back = back; return fn; };

async function readBody(req) {
  const chunks = []; let size = 0;
  if (req.body !== undefined && !req.readable) return typeof req.body === 'object' ? req.body : fields(String(req.body));
  for await (const ch of req) { size += ch.length; if (size > 2_000_000) throw new Stop('That is too large to send.', 413); chunks.push(ch); }
  const s = Buffer.concat(chunks).toString('utf8');
  if ((req.headers['content-type'] ?? '').includes('application/json')) { try { return JSON.parse(s); } catch { throw new Stop('Could not read that request.'); } }
  return fields(s);
}
function fields(s) {
  const o = Object.create(null);
  for (const [k, v] of new URLSearchParams(s)) o[k] = k in o ? [].concat(o[k], v) : v;
  return o;
}

// ---------- Form pieces ----------
export const field = (c, name, label, { type = 'text', value = '', hint, options, attrs = '', required } = {}) => {
  const v = c.form ? c.form.values[name] ?? '' : value ?? '';
  const err = c.form?.errors[name];
  const a = raw(`id="f-${name}" name="${name}" ${attrs}${required ? ' required' : ''}${err ? ` aria-invalid="true"` : ''}${err || hint ? ` aria-describedby="d-${name}"` : ''}`);
  const control = options ? html`<select ${a}>${options.map(([k, t]) => html`<option value="${k}"${String(k) === String(v) ? raw(' selected') : ''}>${t}</option>`)}</select>`
    : type === 'textarea' ? html`<textarea ${a} rows="3">${v}</textarea>`
    : html`<input type="${type}" ${a} value="${type === 'password' ? '' : v}">`;
  return html`<p class="field"><label for="f-${name}">${label}</label>${control}${err ? html`<span class="err" id="d-${name}">${err}</span>` : hint ? html`<small id="d-${name}">${hint}</small>` : ''}</p>`;
};
export const problems = (c) => c.form && Object.keys(c.form.errors).length > 0 && html`<p class="alert" role="alert">${c.form.errors._ ?? 'Check the marked boxes and try again.'}</p>`;
export const csv = (rows) => rows.map((r) => r.map((v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && typeof v !== 'number') s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; }).join(',')).join('\r\n') + '\r\n';
export const whatsapp = (phone, message) => `https://wa.me/${phone ?? ''}?text=${encodeURIComponent(message)}`;
