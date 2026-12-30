import { randomUUID } from 'node:crypto';
import { createApp, html, raw, Stop, Invalid, form, field, problems, sha, token, same, hashPassword, checkPassword, cleanLogin, checkNewPassword, today, addDays, day, when, isDate, isId, num, rupees, plural, text, list, limited, attempt, csv, whatsapp } from './core.js';
import { METHODS, UNITS, PERIODS, LEVELS, range, yearGone, summarise, progress } from './figures.js';
import { readSheet, number } from './import.js';
import { makeSample, clearSamples } from './sample.js';

const RANK = { volunteer: 0, coordinator: 1, admin: 2 };
const ROLES = { volunteer: 'Volunteer: logs activities and takes the register', coordinator: 'Coordinator: also checks entries, manages learners and makes reports', admin: 'Admin: also manages the team, settings and exports' };
const has = (u, r) => u && RANK[u.role] >= RANK[r];

// ---------- Layout ----------
const NAV = [['/', 'Home'], ['/log', 'Log activity'], ['/activities', 'Activities'], ['/learners', 'Learners'], ['/report', 'Report', 'coordinator'], ['/more', 'More']];
const page = (c, title, body, { cls = '' } = {}) => html`<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}${c.user ? ` · ${c.user.org}` : ' · Ediverse impact tracker'}</title><meta name="robots" content="noindex"><meta name="theme-color" content="#4b1139">
<link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="manifest" href="/app.webmanifest"><link rel="stylesheet" href="/style.css"><script src="/app.js" defer></script></head><body class="${cls}" data-user="${c.user?.id ?? ''}">
<a class="skip" href="#main">Skip to content</a>
${c.user ? html`<header><div class="bar"><a class="brand" href="/"><img src="/icon.svg" alt="" width="34" height="34">${c.user.org}</a>
<nav aria-label="Main">${NAV.filter(([, , r]) => !r || has(c.user, r)).map(([h, t]) => html`<a href="${h}"${(h === '/' ? c.path === '/' : c.path.startsWith(h)) ? raw(' aria-current="page"') : ''}>${t}</a>`)}</nav></div></header>
${c.user.demo && html`<p class="strip">Sample organisation with made-up data. It is deleted after 24 hours.</p>`}` : ''}
<p id="outbox" class="strip" role="status" hidden></p>
${c.flash && html`<p class="flash" role="status">${c.flash}</p>`}
<main id="main">${body}</main></body></html>`;
const narrow = (c, title, body) => page(c, title, html`<div class="narrow"><h1>${title}</h1>${body}</div>`);
const act = (action, label, { cls = 'quiet', ask, fields = {} } = {}) => html`<form method="post" action="${action}"${ask ? html` data-ask="${ask}"` : ''}>${Object.entries(fields).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}<button class="${cls}">${label}</button></form>`;
const hbar = (share) => html`<svg class="hbar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="t" width="100" height="6"/><rect class="f" width="${Math.max(0, Math.min(100, share * 100)).toFixed(1)}" height="6"/></svg>`;
const pct = (x) => `${Math.round(x * 100)}%`;
const picker = (c, fields) => html`<form class="filters" method="get" data-auto>${fields.map(([name, label, options, value]) => html`<label>${label}<select name="${name}">${options.map(([v, t]) => html`<option value="${v}"${String(v) === String(value) ? raw(' selected') : ''}>${t}</option>`)}</select></label>`)}<noscript><button>Show</button></noscript></form>`;

export function makeApp(db) {
  const app = createApp({
    db,
    loadUser: (c, id) => db.one(`select u.id,u.org_id,u.name,u.login,u.role,o.name org,o.demo,o.slug,o.public_on,o.about,o.contact from sessions s join users u on u.id=s.user_id join orgs o on o.id=u.org_id where s.id=$1 and s.expires_at>now() and u.active`, [id]),
    errorPage: (c, status, message) => page(c, status === 404 ? 'Not found' : 'Could not do that', html`<div class="narrow"><h1>${status === 404 ? 'Not found' : 'Could not do that'}</h1><p>${message}</p><p><a class="btn" href="/">Go to the home page</a></p></div>`),
  });
  const signed = (c) => c.user ? undefined : c.json ? { json: { error: 'Sign in again to send this.' }, status: 401 } : { to: `/login?next=${encodeURIComponent(c.path + c.url.search)}` };
  const role = (r) => (c) => { const s = signed(c); if (s) return s; if (!has(c.user, r)) throw new Stop(`Only a ${r} can do this. Ask your admin.`, 403); };
  const audit = (c, what, t = db) => t.q('insert into audit(org_id,who,what) values($1,$2,$3)', [c.user.org_id, c.user.name, what]);
  /** Fetches a row only if it belongs to the signed-in person's organisation. */
  const own = async (c, table, id) => (isId(id) && await db.one(`select * from ${table} where id=$1 and org_id=$2`, [id, c.user.org_id])) || (() => { throw new Stop('This does not exist, or was removed.', 404); })();
  const lists = async (c, all) => Object.fromEntries(await Promise.all(['programmes', 'places', 'funders'].map(async (t) => [t, await db.q(`select * from ${t} where org_id=$1 ${all ? '' : 'and active'} order by name`, [c.user.org_id])])));
  const load = (org, from, to, more = '', args = []) => db.q(`select a.*, p.name programme, p.unit, p.kind, l.name place, f.name funder, u.name creator, k.name checker,
    (select count(*)::int from attendance t where t.activity_id=a.id) ticked
    from activities a join programmes p on p.id=a.programme_id join places l on l.id=a.place_id left join funders f on f.id=a.funder_id left join users u on u.id=a.created_by left join users k on k.id=a.checked_by
    where a.org_id=$1 and a.deleted_at is null and ($2::date is null or a.date>=$2) and ($3::date is null or a.date<=$3) ${more} order by a.date desc, a.created_at desc`, [org, from, to, ...args]);
  const levelsOf = (org, to) => db.q('select v.* from levels v join learners n on n.id=v.learner_id where n.org_id=$1 and ($2::date is null or v.date<=$2)', [org, to]);
  const uniqueLearners = async (org, from, to, funder) => (await db.one(`select count(distinct t.learner_id)::int n from attendance t join activities a on a.id=t.activity_id where a.org_id=$1 and a.deleted_at is null and ($2::date is null or a.date>=$2) and ($3::date is null or a.date<=$3) and ($4::uuid is null or a.funder_id=$4)`, [org, from, to, funder ?? null])).n;

  // ---------- Signing in ----------
  const loginPage = (c) => page(c, 'Sign in', html`<div class="gate"><section class="pitch"><img src="/icon.svg" alt="" width="56" height="56"><h1>Every child counted once. Every rupee accounted for.</h1><p>The Ediverse Youth Foundation's record of activities, learners and money.</p>
<form method="post" action="/sample"><button class="gold">Try it with sample data</button></form></section>
<section class="panel"><h2>Sign in</h2>${problems(c)}<form method="post" action="/login"><input type="hidden" name="next" value="${c.form ? c.form.values.next : c.q.next ?? ''}">
${field(c, 'login', 'Mobile number or email', { attrs: 'autocomplete="username"', required: true })}${field(c, 'password', 'Password', { type: 'password', attrs: 'autocomplete="current-password"', required: true })}<button>Sign in</button></form>
<p class="soft">New here? Ask your coordinator for an invite link. Forgot your password? An admin can send you a reset link.</p></section></div>`, { cls: 'plain' });
  app.get('/login', (c) => c.user ? { to: '/' } : loginPage(c));
  app.post('/login', form(loginPage, async (c) => {
    const login = cleanLogin(c.body.login), pw = text(c.body.password, 200), keys = [`in:${c.ip}:${login}`, `in:${c.ip}`, `in:${login}`];
    if (await limited(db, keys[0], 8) || await limited(db, keys[1], 40) || await limited(db, keys[2], 30)) throw new Invalid({ _: 'Too many attempts. Wait 15 minutes, then try again.' });
    const u = login && await db.one('select id,pass,active from users where login=$1', [login]);
    if (!(await checkPassword(pw, u?.pass)) || !u.active) { await attempt(db, ...keys); throw new Invalid({ _: 'That login and password do not match.' }); }
    await db.q('update users set seen_at=now() where id=$1', [u.id]);
    await c.signIn(u.id);
    return { to: /^\/(?![/\\])/.test(c.body.next ?? '') ? c.body.next : '/' };
  }));
  app.post('/logout', async (c) => { await c.signOut(); return { to: '/login?out=1' }; });
  app.post('/sample', async (c) => {
    if (await limited(db, `sample:${c.ip}`, 6, 60)) throw new Stop('Too many samples from this connection. Try again in an hour.', 429);
    await attempt(db, `sample:${c.ip}`);
    await c.signIn(await makeSample(db), 1); return { to: '/' };
  });

  const account = (c) => html`${field(c, 'name', 'Your name', { required: true, attrs: 'autocomplete="name"' })}${field(c, 'login', 'Mobile number or email', { required: true, attrs: 'autocomplete="username"', hint: 'You will sign in with this.' })}${field(c, 'password', 'Choose a password', { type: 'password', required: true, attrs: 'autocomplete="new-password"', hint: 'At least 10 characters. Three unrelated words work well.' })}`;
  const readAccount = async (c, t = db) => {
    const e = {}, name = text(c.body.name, 80), login = cleanLogin(c.body.login), weak = checkNewPassword(c.body.password);
    if (name.length < 2) e.name = 'Enter your name.';
    if (!login) e.login = 'Enter a 10-digit mobile number or an email address.';
    else if (await t.one('select 1 from users where login=$1', [login])) e.login = 'This already has an account. Sign in instead.';
    if (weak) e.password = weak;
    if (Object.keys(e).length) throw new Invalid(e);
    return [name, login, await hashPassword(c.body.password)];
  };
  const started = () => db.one('select 1 from orgs where not demo limit 1');
  const startPage = async (c) => await started() ? { to: '/login' } : narrow(c, 'Set up the tracker', html`<p>This creates the first admin account. It works once.</p>${problems(c)}<form method="post">${field(c, 'code', 'Setup code', { required: true, attrs: 'autocomplete="off"' })}${field(c, 'org', 'Organisation', { value: 'Ediverse Youth Foundation', required: true })}${account(c)}<button>Create the organisation</button></form>`);
  app.get('/start', startPage);
  app.post('/start', form(startPage, async (c) => {
    if (await limited(db, `start:${c.ip}`, 8)) throw new Stop('Too many attempts. Wait 15 minutes.', 429);
    if (!process.env.SETUP_CODE_SHA256 || !same(sha(text(c.body.code)), process.env.SETUP_CODE_SHA256)) { await attempt(db, `start:${c.ip}`); throw new Invalid({ code: 'That setup code is not right.' }); }
    const org = text(c.body.org, 80); if (!org) throw new Invalid({ org: 'Enter the organisation name.' });
    const [name, login, pass] = await readAccount(c);
    const id = await db.tx(async (t) => {
      await t.q('lock table orgs in exclusive mode');
      if (await t.one('select 1 from orgs where not demo limit 1')) throw new Stop('Setup is already done. Sign in instead.');
      const slug = org.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'impact';
      const o = await t.one('insert into orgs(name,slug) values($1,$2) returning id', [org, slug]);
      for (const p of [['Learning classes', 'teaching', 'children'], ['Food and clothing drive', 'outreach', 'people'], ['Stray animal feeding', 'outreach', 'animals']]) await t.q('insert into programmes(org_id,name,kind,unit) values($1,$2,$3,$4)', [o.id, ...p]);
      return (await t.one(`insert into users(org_id,name,login,pass,role) values($1,$2,$3,$4,'admin') returning id`, [o.id, name, login, pass])).id;
    });
    await c.signIn(id); return c.go('/settings', 'Ready. Check the programmes, add your places, then invite the team.');
  }));

  const recover = (c) => narrow(c, 'Recover an admin account', html`${problems(c)}<form method="post">${field(c, 'code', 'Setup code', { required: true, attrs: 'autocomplete="off"' })}${field(c, 'login', 'Your login', { required: true })}${field(c, 'password', 'New password', { type: 'password', required: true, attrs: 'autocomplete="new-password"', hint: 'At least 10 characters.' })}<button>Save and sign in</button></form>`);
  app.get('/recover', recover);
  app.post('/recover', form(recover, async (c) => {
    if (await limited(db, `start:${c.ip}`, 8)) throw new Stop('Too many attempts. Wait 15 minutes.', 429);
    const u = await db.one(`select u.id from users u join orgs o on o.id=u.org_id where u.role='admin' and u.active and not o.demo and u.login=$1`, [cleanLogin(c.body.login)]), w = checkNewPassword(c.body.password);
    if (!process.env.SETUP_CODE_SHA256 || !same(sha(text(c.body.code)), process.env.SETUP_CODE_SHA256) || !u) { await attempt(db, `start:${c.ip}`); throw new Invalid({ _: 'The code or login is not right.' }); }
    if (w) throw new Invalid({ password: w });
    await db.q('update users set pass=$2 where id=$1', [u.id, await hashPassword(c.body.password)]); await db.q('delete from sessions where user_id=$1', [u.id]);
    await c.signIn(u.id); return c.go('/', 'Password changed.');
  }));

  const link = async (c) => (await db.one(`select l.*, o.name org, u.name person from links l join orgs o on o.id=l.org_id left join users u on u.id=l.user_id where l.id=$1 and l.expires_at>now() and l.uses_left>0`, [sha(c.params.token)])) ?? (() => { throw new Stop('This link has expired or was already used. Ask for a new one.', 410); })();
  const joinPage = async (c) => { const l = await link(c); return narrow(c, l.user_id ? 'Choose a new password' : `Join ${l.org}`, html`${problems(c)}<form method="post">${l.user_id ? html`<p>For ${l.person}'s account.</p>${field(c, 'password', 'New password', { type: 'password', required: true, attrs: 'autocomplete="new-password"', hint: 'At least 10 characters.' })}` : html`<p>You are joining as a ${l.role}.</p>${account(c)}`}<button>${l.user_id ? 'Save and sign in' : 'Join'}</button></form>`); };
  app.get('/join/:token', joinPage);
  app.post('/join/:token', form(joinPage, async (c) => {
    const l = await link(c);
    const weak = l.user_id && checkNewPassword(c.body.password); if (weak) throw new Invalid({ password: weak });
    const acct = l.user_id ? null : await readAccount(c), hash = l.user_id && await hashPassword(c.body.password);
    const id = await db.tx(async (t) => {
      if (!(await t.one('update links set uses_left=uses_left-1 where id=$1 and uses_left>0 and expires_at>now() returning id', [l.id]))) throw new Stop('This link was already used.', 410);
      if (l.user_id) { await t.q('update users set pass=$1 where id=$2', [hash, l.user_id]); await t.q('delete from sessions where user_id=$1', [l.user_id]); return l.user_id; }
      const u = await t.one('insert into users(org_id,name,login,pass,role) values($1,$2,$3,$4,$5) returning id', [l.org_id, ...acct, l.role]);
      await t.q('insert into audit(org_id,who,what) values($1,$2,$3)', [l.org_id, acct[0], `Joined as ${l.role}`]); return u.id;
    });
    await c.signIn(id); return c.go('/', l.user_id ? 'Password changed. Other devices are signed out.' : 'Welcome. Log your first activity when you are ready.');
  }));

  // ---------- Home ----------
  const chart = (months) => { const max = Math.max(1, ...months.map((m) => m.n)), step = Math.ceil(months.length / 6);
    return html`<div class="chart" role="img" aria-label="People reached by month: ${months.map((m) => `${m.month} ${m.n}`).join(', ')}">${months.map((m, i) => html`<div${i % step ? '' : raw(' class="tick"')}><b>${m.n || ''}</b><svg viewBox="0 0 10 100" preserveAspectRatio="none"><rect y="${(100 - m.n / max * 100).toFixed(1)}" width="10" height="${(m.n / max * 100).toFixed(1)}"/></svg><span>${new Date(`${m.month}-01T00:00:00Z`).toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' })}${i === 0 || m.month.endsWith('-01') ? html`<br>${m.month.slice(0, 4)}` : ''}</span></div>`)}</div>`; };

  async function attention(c) {
    const org = c.user.org_id, out = [], boss = has(c.user, 'coordinator');
    const back = await db.one(`select count(*)::int n from activities where org_id=$1 and created_by=$2 and status='returned' and deleted_at is null`, [org, c.user.id]);
    if (back.n) out.push([`${plural(back.n, 'entry', 'entries')} sent back to you to fix`, '/activities?status=returned&who=me']);
    if (!boss) return out;
    const wait = await db.one(`select count(*)::int n, min(created_at) old from activities where org_id=$1 and status='waiting' and deleted_at is null`, [org]);
    if (wait.n) out.push([`${plural(wait.n, 'entry', 'entries')} waiting to be checked, oldest from ${when(wait.old)}`, '/activities?status=waiting']);
    const gone = await db.one(`select count(*)::int n from (select n.id from learners n join attendance t on t.learner_id=n.id join activities a on a.id=t.activity_id and a.deleted_at is null where n.org_id=$1 and n.left_on is null group by n.id having max(a.date) < $2) x`, [org, addDays(today(), -30)]);
    if (gone.n) out.push([`${plural(gone.n, 'child has', 'children have')} not come to a class for 30 days`, '/learners?show=missing']);
    const once = await db.one(`select count(*)::int n from learners n where org_id=$1 and left_on is null and joined < $2 and not exists(select 1 from levels v where v.learner_id=n.id and v.date > $2)`, [org, addDays(today(), -120)]);
    if (once.n) out.push([`${plural(once.n, 'child has', 'children have')} no learning test in the last 4 months`, '/learners/test']);
    const f = await db.q(`select f.name, f.received, coalesce(sum(a.spend),0) spent from funders f left join activities a on a.funder_id=f.id and a.deleted_at is null where f.org_id=$1 and f.active group by f.id having coalesce(sum(a.spend),0) > f.received and f.received > 0`, [org]);
    for (const x of f) out.push([`${x.name}: ${rupees(x.spent - x.received)} more spent than received`, '/report']);
    return out;
  }
  app.get('/', async (c) => {
    if (!c.user) { await clearSamples(db); return loginPage(c); }
    const period = c.q.period in PERIODS ? c.q.period : 'fy', [from, to] = range(period), org = c.user.org_id;
    const [acts, kids, lv, todo, { programmes }] = await Promise.all([load(org, from, to), uniqueLearners(org, from, to), levelsOf(org, to), attention(c), lists(c)]);
    const s = summarise(acts), p = progress(lv), gone = yearGone();
    if (!acts.length && !(await db.one('select 1 from activities where org_id=$1 limit 1', [org]))) return page(c, 'Home', html`<div class="narrow"><h1>Nothing logged yet</h1><p>The first entry takes under a minute. Start with the last thing your team did.</p><p class="actions"><a class="btn" href="/log">Log an activity</a>${has(c.user, 'admin') && html`<a class="btn quiet" href="/import">Bring in a spreadsheet</a>`}</p></div>`);
    const learn = (k, label) => p[k].twice ? html`<div class="row"><p><b>${label}</b><span>${p[k].up} of ${p[k].twice} moved up</span></p>${hbar(p[k].up / p[k].twice)}<small>${p[k].down ? `${p[k].down} moved down. ` : ''}${p[k].tested - p[k].twice ? `${plural(p[k].tested - p[k].twice, 'child', 'children')} tested only once, not counted.` : ''}</small></div>` : html`<div class="row"><p><b>${label}</b><span>No child tested twice yet</span></p></div>`;
    return page(c, 'Home', html`<section class="hero"><div class="wrap">${picker(c, [['period', 'Period', Object.entries(PERIODS), period]])}
<h1>${num(s.reached)} people reached${kids ? html`, ${plural(kids, 'child', 'children')} in class` : ''}</h1><p>People reached is attendance: someone who comes twice counts twice. Children in class are counted once each.</p>${s.months.length > 0 && chart(s.months)}</div></section>
<div class="wrap">${todo.length > 0 && html`<section class="todo"><h2>Needs attention</h2><ul>${todo.map(([t, h]) => html`<li><a href="${h}">${t}</a></li>`)}</ul></section>`}
<dl class="figures"><div><dt>Activities</dt><dd>${num(s.count)}</dd></div><div><dt>Money spent</dt><dd>${rupees(Math.round(s.spend))}</dd></div><div><dt>Volunteer hours</dt><dd>${num(s.hours)}</dd></div>${s.others.map((o) => html`<div><dt>${o.unit === 'animals' ? 'Animals helped' : 'Items given'}</dt><dd>${num(o.reached)}</dd></div>`)}</dl>
<div class="two"><section><h2>Are children learning?</h2>${learn('reading', 'Reading')}${learn('maths', 'Maths')}<p class="soft">First test compared with the latest, for every child tested at least twice.</p></section>
<section><h2>Are we on track this year?</h2>${programmes.filter((x) => x.goal).map((x) => { const g = acts.filter((a) => a.programme_id === x.id && a.date >= range('fy')[0]).reduce((t, a) => t + a.reached, 0); return period === 'fy' && html`<div class="row"><p><b>${x.name}</b><span>${num(g)} of ${num(x.goal)}</span></p>${hbar(g / x.goal)}<small>${g / x.goal >= gone ? 'On track' : `Behind: ${pct(g / x.goal)} of the goal with ${pct(gone)} of the year gone`}</small></div>`; })}
${period !== 'fy' ? html`<p>Goals run from April to March. Choose “This financial year” to see them.</p>` : !programmes.some((x) => x.goal) && html`<p>No yearly goals set. ${has(c.user, 'admin') ? html`<a href="/settings">Set one for each programme</a>.` : 'An admin can set them.'}</p>`}</section></div>
<section class="trust"><h2>How far can these numbers be trusted?</h2><div class="two"><div class="row"><p><b>Backed by a list of names</b><span>${pct(s.named)}</span></p>${hbar(s.named)}<small>Register or sign-in sheet. The rest are headcounts and estimates.</small></div><div class="row"><p><b>Checked by a second person</b><span>${pct(s.checked)}</span></p>${hbar(s.checked)}<small>Nobody can check their own entry.</small></div></div></section></div>`);
  });

  // ---------- Log an activity ----------
  const logPage = async (c) => {
    const id = c.params.id, a = id ? await own(c, 'activities', id) : null;
    if (a) mayEdit(c, a);
    const [{ programmes, places, funders }, kids, ticked] = await Promise.all([lists(c, !!a), db.q('select id,code,name,grp from learners where org_id=$1 and (left_on is null or $2::uuid is not null) order by grp, code', [c.user.org_id, id ?? null]), a ? db.q('select learner_id from attendance where activity_id=$1', [id]) : []]);
    const on = new Set(c.form ? list(c.form.values.present) : ticked.map((t) => t.learner_id)), groups = [...new Set(kids.map((k) => k.grp))], boss = has(c.user, 'coordinator');
    if (!programmes.length) return narrow(c, 'Log activity', html`<p>Add a programme first, in <a href="/settings">Settings</a>. Only an admin can do this.</p>`);
    const pick = (rows, blank) => [...(blank ? [['', blank]] : []), ...rows.map((r) => [r.id, r.name])];
    return narrow(c, a ? 'Edit activity' : 'Log activity', html`${a?.status === 'returned' && html`<p class="alert">Sent back: ${a.return_note}</p>`}${problems(c)}
<form method="post" id="log"${a ? '' : raw(' data-new')}><input type="hidden" name="id" value="${c.form?.values.id ?? a?.id ?? randomUUID()}">
<div class="pair">${field(c, 'date', 'Date', { type: 'date', value: a?.date ?? today(), required: true, attrs: `max="${today()}"` })}
<p class="field"><label for="f-programme">Programme</label><select id="f-programme" name="programme">${programmes.map((p) => html`<option value="${p.id}" data-kind="${p.kind}" data-unit="${UNITS[p.unit]}"${(c.form?.values.programme ?? a?.programme_id) === p.id ? raw(' selected') : ''}>${p.name}</option>`)}</select></p></div>
${field(c, 'place', 'Place', { value: a ? places.find((p) => p.id === a.place_id)?.name : '', required: true, attrs: 'list="places" autocomplete="off"', hint: 'Pick one, or type a new place.' })}<datalist id="places">${places.map((p) => html`<option value="${p.name}">`)}</datalist>
${kids.length > 0 && html`<fieldset id="register"><legend>Who came?</legend><p class="soft">Tick each child. The count fills in by itself.</p>${groups.map((g) => html`<details${groups.length < 3 || kids.some((k) => k.grp === g && on.has(k.id)) ? raw(' open') : ''}><summary>${g}</summary>${kids.filter((k) => k.grp === g).map((k) => html`<label class="tick"><input type="checkbox" name="present" value="${k.id}"${on.has(k.id) ? raw(' checked') : ''}>${k.name || 'No name kept'} <small>${k.code}</small></label>`)}</details>`)}</fieldset>`}
<div class="pair">${field(c, 'reached', 'Number reached', { value: a?.reached, attrs: 'inputmode="numeric"', hint: 'Leave empty if you ticked names.' })}${field(c, 'method', 'How were they counted?', { value: a?.method ?? 'headcount', options: Object.entries(METHODS) })}</div>
<div class="pair three">${field(c, 'volunteers', 'Volunteers', { value: a?.volunteers || '', attrs: 'inputmode="numeric"' })}${field(c, 'hours', 'Hours each', { value: a?.hours || '', attrs: 'inputmode="decimal"' })}${field(c, 'spend', 'Money spent (₹)', { value: a?.spend || '', attrs: 'inputmode="decimal"' })}</div>
${funders.length > 0 && field(c, 'funder', 'Paid for by', { value: a?.funder_id ?? '', options: pick(funders, 'Not linked to a donor') })}
${field(c, 'evidence', 'Link to photos or bills', { value: a?.evidence, attrs: 'inputmode="url" placeholder="https://"', hint: 'For example a shared Drive folder.' })}
${field(c, 'notes', 'What happened?', { type: 'textarea', value: a?.notes, hint: "Please leave out children's full names." })}
<button>${a ? 'Save changes' : 'Save activity'}</button>${!boss && html`<p class="soft">A coordinator checks each entry before it goes in the public total.</p>`}</form>${a && html`<div class="danger-zone">${act(`/activities/${a.id}/delete`, 'Delete this activity', { cls: 'danger', ask: 'Delete this activity? An admin can bring it back.' })}</div>`}`);
  };
  const mayEdit = (c, a) => { if (a.deleted_at) throw new Stop('This activity was deleted.', 404); if (!has(c.user, 'coordinator') && (a.created_by !== c.user.id || a.status === 'checked')) throw new Stop('You can change your own entries until they are checked. Ask a coordinator.', 403); };
  const saveLog = form(logPage, async (c) => {
    const old = c.params.id ? await own(c, 'activities', c.params.id) : null, b = c.body, e = {}, org = c.user.org_id;
    if (old) mayEdit(c, old);
    const id = old?.id ?? (isId(b.id) ? b.id : randomUUID());
    const present = [...new Set(list(b.present).filter(isId))], ticks = present.length ? (await db.q('select id from learners where org_id=$1 and id=any($2::uuid[])', [org, present])).map((r) => r.id) : [];
    if (!isDate(b.date)) e.date = 'Choose the date.'; else if (b.date > today()) e.date = 'Log activities after they happen.'; else if (b.date < '1990-01-01') e.date = 'Check the year.';
    const prog = isId(b.programme) && await db.one('select * from programmes where id=$1 and org_id=$2', [b.programme, org]); if (!prog) e.programme = 'Choose a programme.';
    const place = text(b.place, 80); if (!place) e.place = 'Say where it happened.';
    const n = (k, max, whole) => { const v = number(b[k]); if (Number.isNaN(v) || v > max || (whole && !Number.isInteger(v))) e[k] = whole ? 'Enter a whole number.' : 'Enter a number.'; return v; };
    let reached = n('reached', 1e7, true); const volunteers = n('volunteers', 1e5, true), hours = n('hours', 1000), spend = n('spend', 1e10);
    let method = b.method in METHODS ? b.method : 'estimate';
    const reg = prog?.kind === 'teaching' ? ticks : [];
    if (reg.length) { reached = reg.length; method = 'register'; delete e.reached; }
    else if (text(b.reached) === '') e.reached = 'Enter how many were reached. Zero is fine.';
    else if (method === 'register') { e.method = 'Tick the names above, or choose another way of counting.'; }
    const funder = isId(b.funder) && await db.one('select id from funders where id=$1 and org_id=$2', [b.funder, org]);
    const evidence = text(b.evidence, 500); if (evidence && !/^https:\/\/\S+$/.test(evidence)) e.evidence = 'Paste a link that starts with https://';
    if (Object.keys(e).length) throw new Invalid(e);
    // A phone that lost signal may send the same entry twice. Same id means same entry.
    if (!old) { const dup = await db.one('select org_id from activities where id=$1', [id]); if (dup) { if (dup.org_id !== org) throw new Stop('Reload the page and try again.'); return c.json ? { json: { ok: true } } : c.go('/activities', 'Already saved.'); } }
    await db.tx(async (t) => {
      const pl = await t.one('insert into places(org_id,name) values($1,$2) on conflict (org_id, lower(name)) do update set active=true returning id', [org, place]);
      const v = [b.date, prog.id, pl.id, funder ? funder.id : null, reached, method, volunteers, hours, spend, text(b.notes, 1000), evidence];
      if (old) await t.q(`update activities set date=$3,programme_id=$4,place_id=$5,funder_id=$6,reached=$7,method=$8,volunteers=$9,hours=$10,spend=$11,notes=$12,evidence=$13,status='waiting',checked_by=null,checked_at=null,return_note='',updated_at=now() where id=$1 and org_id=$2`, [id, org, ...v]);
      else await t.q('insert into activities(id,org_id,date,programme_id,place_id,funder_id,reached,method,volunteers,hours,spend,notes,evidence,created_by) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)', [id, org, ...v, c.user.id]);
      await t.q('delete from attendance where activity_id=$1', [id]);
      if (reg.length) await t.q('insert into attendance select $1, unnest($2::uuid[])', [id, reg]);
      await audit(c, `${old ? `Changed (was ${old.reached} reached, ${rupees(old.spend)})` : 'Logged'}: ${prog.name}, ${day(b.date)}, ${reached} reached, ${rupees(spend)}`, t);
    });
    return c.json ? { json: { ok: true } } : c.go('/activities', old ? 'Saved. It needs checking again.' : 'Saved.');
  });
  app.get('/log', signed, logPage); app.post('/log', signed, saveLog);
  app.get('/activities/:id/edit', signed, logPage); app.post('/activities/:id/edit', signed, saveLog);

  // ---------- Activities ----------
  const STATUS = { waiting: 'Waiting to be checked', checked: 'Checked', returned: 'Sent back' };
  app.get('/activities', signed, async (c) => {
    const { programmes } = await lists(c, true), more = [], args = [];
    if (c.q.status in STATUS) { args.push(c.q.status); more.push(`and a.status=$${args.length + 3}`); }
    if (isId(c.q.programme)) { args.push(c.q.programme); more.push(`and a.programme_id=$${args.length + 3}`); }
    if (c.q.who === 'me') { args.push(c.user.id); more.push(`and a.created_by=$${args.length + 3}`); }
    const rows = await load(c.user.org_id, null, null, more.join(' '), args), n = Math.max(40, Math.min(5000, parseInt(c.q.n, 10) || 40)), boss = has(c.user, 'coordinator');
    return page(c, 'Activities', html`<div class="wrap pad"><div class="head"><h1>Activities</h1><a class="btn" href="/log">Log activity</a></div>
${picker(c, [['status', 'Status', [['', 'All'], ...Object.entries(STATUS)], c.q.status ?? ''], ['programme', 'Programme', [['', 'All'], ...programmes.map((p) => [p.id, p.name])], c.q.programme ?? ''], ['who', 'Logged by', [['', 'Anyone'], ['me', 'Me']], c.q.who ?? '']])}
<p class="soft">${plural(rows.length, 'activity', 'activities')}</p><ul class="list">${rows.slice(0, n).map((a) => html`<li id="a-${a.id}"><div class="n">${num(a.reached)}<small>${UNITS[a.unit]}</small></div><div><h3>${a.programme}</h3><p>${day(a.date)}, ${a.place}. ${METHODS[a.method]}.${a.spend ? ` ${rupees(a.spend)} spent${a.funder ? `, ${a.funder}` : ''}.` : ''}</p>${a.notes && html`<p>${a.notes}</p>`}
<p class="state ${a.status}">${a.status === 'checked' ? `Checked by ${a.checker ?? 'a former member'}` : STATUS[a.status]}${a.status === 'returned' ? `: ${a.return_note}` : ''}. <span class="soft">Logged by ${a.creator ?? 'a former member'}.</span>${a.evidence && html` <a href="${a.evidence}" rel="noopener noreferrer nofollow" target="_blank">Photos or bills</a>`}</p></div>
<div class="act">${(boss || (a.created_by === c.user.id && a.status !== 'checked')) && html`<a href="/activities/${a.id}/edit">Edit</a>`}${boss && a.status === 'waiting' && (a.created_by === c.user.id ? html`<small>Someone else must check this</small>` : html`${act(`/activities/${a.id}/check`, 'Mark checked', { cls: 'small' })}<details><summary>Send back</summary><form method="post" action="/activities/${a.id}/return"><label>What needs fixing?<input name="note" required maxlength="300"></label><button class="small">Send back</button></form></details>`)}</div></li>`)}</ul>
${rows.length > n && html`<p><a class="btn quiet" href="?${new URLSearchParams({ ...c.q, n: n + 100 })}">Show more</a></p>`}${!rows.length && html`<p>Nothing matches. Change the filters above.</p>`}</div>`);
  });
  app.post('/activities/:id/check', role('coordinator'), async (c) => {
    const a = await own(c, 'activities', c.params.id);
    if (a.created_by === c.user.id) throw new Stop('Someone else must check your own entry.', 403);
    const r = await db.q(`update activities set status='checked', checked_by=$2, checked_at=now() where id=$1 and status='waiting' and deleted_at is null returning id`, [a.id, c.user.id]);
    if (!r.length) throw new Stop('This entry changed. Reload the list.'); await audit(c, `Checked an activity of ${day(a.date)}, ${a.reached} reached`);
    return c.go('/activities?status=waiting', 'Checked.');
  });
  app.post('/activities/:id/return', role('coordinator'), async (c) => {
    const a = await own(c, 'activities', c.params.id), note = text(c.body.note, 300); if (!note) throw new Stop('Say what needs fixing.');
    await db.q(`update activities set status='returned', return_note=$2, checked_by=null, checked_at=null where id=$1`, [a.id, note]); await audit(c, `Sent back an activity of ${day(a.date)}: ${note}`);
    return c.go('/activities?status=waiting', 'Sent back.');
  });
  app.post('/activities/:id/delete', signed, async (c) => { const a = await own(c, 'activities', c.params.id); mayEdit(c, a); await db.q('update activities set deleted_at=now() where id=$1', [a.id]); await audit(c, `Deleted an activity of ${day(a.date)}, ${a.reached} reached`); return c.go('/activities', 'Deleted. An admin can bring it back from History.'); });
  app.post('/activities/:id/restore', role('admin'), async (c) => { const a = await own(c, 'activities', c.params.id); await db.q(`update activities set deleted_at=null, status='waiting', checked_by=null where id=$1`, [a.id]); await audit(c, `Brought back an activity of ${day(a.date)}`); return c.go('/history', 'Brought back.'); });

  // ---------- Learners ----------
  const kids = (c, more = '', args = []) => db.q(`select n.*, (select max(a.date) from attendance t join activities a on a.id=t.activity_id and a.deleted_at is null where t.learner_id=n.id) last_seen, (select count(*)::int from attendance t join activities a on a.id=t.activity_id and a.deleted_at is null where t.learner_id=n.id) sessions,
    (select level from levels v where v.learner_id=n.id and subject='reading' order by date desc limit 1) reading, (select level from levels v where v.learner_id=n.id and subject='maths' order by date desc limit 1) maths from learners n where n.org_id=$1 ${more} order by n.grp, n.code`, [c.user.org_id, ...args]);
  app.get('/learners', signed, async (c) => {
    const show = c.q.show ?? '', rows = (await kids(c)).filter((k) => show === 'left' ? k.left_on : !k.left_on && (show !== 'missing' || (k.last_seen && k.last_seen < addDays(today(), -30)))), boss = has(c.user, 'coordinator');
    return page(c, 'Learners', html`<div class="wrap pad"><div class="head"><h1>Learners</h1><p class="actions">${boss && html`<a class="btn" href="/learners/new">Add a child</a>`}<a class="btn quiet" href="/learners/test">Record learning tests</a></p></div>
${picker(c, [['show', 'Show', [['', 'In class now'], ['missing', 'Not seen for 30 days'], ['left', 'Left']], show]])}
${rows.length ? html`<div class="scroll"><table><thead><tr><th>Child</th><th>Group</th><th>Classes</th><th>Last came</th><th>Reading</th><th>Maths</th></tr></thead><tbody>${rows.map((k) => html`<tr><td><a href="/learners/${k.id}">${k.name || k.code}</a>${k.name && html` <small>${k.code}</small>`}</td><td>${k.grp}</td><td>${k.sessions}</td><td>${k.last_seen ? day(k.last_seen) : 'Not yet'}</td><td>${LEVELS.reading[k.reading] ?? 'Not tested'}</td><td>${LEVELS.maths[k.maths] ?? 'Not tested'}</td></tr>`)}</tbody></table></div>` : html`<p>${show ? 'No one here.' : 'No learners yet. Add the children in one class, then take the register when you log it.'}</p>`}</div>`);
  });
  const learnerForm = (c, k) => html`${problems(c)}<form method="post">${field(c, 'grp', 'Class or group', { value: k?.grp, required: true })}${field(c, 'birth_year', 'Year of birth, if known', { value: k?.birth_year, attrs: 'inputmode="numeric" maxlength="4"' })}
<fieldset class="consent"><legend>Name, only with a parent's consent</legend><p>Without consent, leave this empty. The child still gets a code and counts in every total.</p>${field(c, 'name', 'First name or nickname', { value: k?.name, attrs: 'maxlength="40" autocomplete="off"' })}
<label class="tick"><input type="checkbox" name="consent" value="1"${(c.form ? c.form.values.consent : k?.consent_on) ? raw(' checked') : ''}>A parent or guardian agreed to us keeping this child's name and progress</label>${field(c, 'consent_how', 'How is that recorded?', { value: k?.consent_how, hint: 'For example: signed form in the 2026 folder.' })}</fieldset><button>${k ? 'Save' : 'Add child'}</button></form>`;
  const readLearner = (c) => {
    const b = c.body, e = {}, grp = text(b.grp, 40), name = text(b.name, 40), y = text(b.birth_year), how = text(b.consent_how, 200);
    if (!grp) e.grp = 'Enter a group, such as Group A.';
    if (y && !(/^\d{4}$/.test(y) && +y >= 1930 && +y <= new Date().getFullYear())) e.birth_year = 'Enter a year, such as 2016.';
    if (name && !b.consent) e.name = 'Tick consent below, or leave the name empty.';
    if (b.consent && !how) e.consent_how = 'Say where the consent is kept.';
    if (Object.keys(e).length) throw new Invalid(e);
    return { grp, name, y: y ? +y : null, how: b.consent ? how : '', ok: !!b.consent };
  };
  const newKid = (c) => narrow(c, 'Add a child', learnerForm(c));
  app.get('/learners/new', role('coordinator'), newKid);
  app.post('/learners/new', role('coordinator'), form(newKid, async (c) => {
    const v = readLearner(c);
    const code = await db.tx(async (t) => {
      await t.q('select id from orgs where id=$1 for update', [c.user.org_id]);
      const { n } = await t.one(`select coalesce(max(substring(code from 3)::int),0)+1 n from learners where org_id=$1`, [c.user.org_id]), code = `L-${String(n).padStart(3, '0')}`;
      await t.q('insert into learners(org_id,code,name,grp,birth_year,joined,consent_on,consent_how) values($1,$2,$3,$4,$5,$6,$7,$8)', [c.user.org_id, code, v.name, v.grp, v.y, today(), v.ok ? today() : null, v.how]);
      await audit(c, `Added learner ${code}`, t); return code;
    });
    return c.go('/learners/new', `Added as ${code}. Add the next child, or go to Learners.`);
  }));
  const testPage = async (c) => {
    const rows = await kids(c, 'and n.left_on is null'), groups = [...new Set(rows.map((r) => r.grp))], g = groups.includes(c.q.group) ? c.q.group : groups[0], subject = c.q.subject === 'maths' ? 'maths' : 'reading';
    return page(c, 'Learning tests', html`<div class="narrow wide"><h1>Learning tests</h1>${rows.length ? html`<p>Ask each child to try the levels in order. Record the highest one they manage comfortably. These are the levels used in India's ASER survey.</p>${picker(c, [['group', 'Group', groups.map((x) => [x, x]), g], ['subject', 'Subject', [['reading', 'Reading'], ['maths', 'Maths']], subject]])}
${problems(c)}<form method="post"><input type="hidden" name="subject" value="${subject}">${field(c, 'date', 'Date of the test', { type: 'date', value: today(), required: true, attrs: `max="${today()}"` })}${rows.filter((r) => r.grp === g).map((k) => html`<p class="field line"><label for="k-${k.id}">${k.name || k.code} <small>last: ${LEVELS[subject][k[subject]] ?? 'not tested'}</small></label><select id="k-${k.id}" name="k-${k.id}"><option value="">Not tested today</option>${LEVELS[subject].map((l, i) => html`<option value="${i}">${l}</option>`)}</select></p>`)}<button>Save results</button></form>` : html`<p>Add learners first.</p>`}</div>`);
  };
  app.get('/learners/test', signed, testPage);
  app.post('/learners/test', signed, form(testPage, async (c) => {
    const s = c.body.subject; if (!(s in LEVELS)) throw new Stop('Choose a subject.');
    if (!isDate(c.body.date) || c.body.date > today()) throw new Invalid({ date: 'Choose today or an earlier date.' });
    const got = Object.entries(c.body).filter(([k, v]) => k.startsWith('k-') && isId(k.slice(2)) && /^[0-4]$/.test(v)); if (!got.length) throw new Invalid({ _: 'Choose a level for at least one child.' });
    await db.tx(async (t) => { for (const [k, v] of got) await t.q('insert into levels(learner_id,subject,level,date,by_user) select id,$3,$4,$5,$6 from learners where id=$1 and org_id=$2 on conflict(learner_id,subject,date) do update set level=excluded.level, by_user=excluded.by_user', [k.slice(2), c.user.org_id, s, +v, c.body.date, c.user.id]); await audit(c, `Recorded ${s} tests for ${plural(got.length, 'child', 'children')}, ${day(c.body.date)}`, t); });
    return c.go('/learners', `Saved ${plural(got.length, 'result')}.`);
  }));
  const kidPage = async (c) => {
    const k = await own(c, 'learners', c.params.id), boss = has(c.user, 'coordinator'), [lv, seen] = await Promise.all([db.q('select * from levels where learner_id=$1 order by date desc', [k.id]), db.q('select a.date, p.name from attendance t join activities a on a.id=t.activity_id join programmes p on p.id=a.programme_id where t.learner_id=$1 and a.deleted_at is null order by a.date desc', [k.id])]);
    return narrow(c, k.name || k.code, html`<p class="soft">${k.code}, ${k.grp}. Joined ${day(k.joined)}.${k.left_on ? ` Left ${day(k.left_on)}.` : ''}</p>
<h2>Learning</h2>${lv.length ? html`<table><thead><tr><th>Date</th><th>Subject</th><th>Level</th></tr></thead><tbody>${lv.map((l) => html`<tr><td>${day(l.date)}</td><td>${l.subject === 'maths' ? 'Maths' : 'Reading'}</td><td>${LEVELS[l.subject][l.level]}</td></tr>`)}</tbody></table>` : html`<p>Not tested yet.</p>`}
<h2>Classes</h2><p>${plural(seen.length, 'class', 'classes')} attended${seen.length ? `, most recently ${day(seen[0].date)}` : ''}.</p>
${boss && html`<details${c.form ? raw(' open') : ''}><summary>Edit details</summary>${learnerForm(c, k)}</details><div class="actions danger-zone">${act(`/learners/${k.id}/left`, k.left_on ? 'Back in class' : 'Mark as left')}${(k.name || k.consent_on) && act(`/learners/${k.id}/forget`, 'Erase name and consent', { cls: 'danger', ask: 'Erase this name for good? The code and totals stay. This cannot be undone.' })}</div>`}`);
  };
  app.get('/learners/:id', signed, kidPage);
  app.post('/learners/:id', role('coordinator'), form(kidPage, async (c) => { const k = await own(c, 'learners', c.params.id), v = readLearner(c); await db.q('update learners set grp=$2,name=$3,birth_year=$4,consent_how=$5,consent_on=case when $6 then coalesce(consent_on,$7::date) end where id=$1', [k.id, v.grp, v.name, v.y, v.how, v.ok, today()]); await audit(c, `Edited learner ${k.code}`); return c.go(`/learners/${k.id}`, 'Saved.'); }));
  app.post('/learners/:id/left', role('coordinator'), async (c) => { const k = await own(c, 'learners', c.params.id); await db.q('update learners set left_on=$2 where id=$1', [k.id, k.left_on ? null : today()]); await audit(c, `${k.left_on ? 'Returned' : 'Left'}: learner ${k.code}`); return c.go('/learners', 'Saved.'); });
  app.post('/learners/:id/forget', role('coordinator'), async (c) => { const k = await own(c, 'learners', c.params.id); await db.q(`update learners set name='', birth_year=null, consent_on=null, consent_how='' where id=$1`, [k.id]); await audit(c, `Erased the name of learner ${k.code}`); return c.go(`/learners/${k.id}`, 'Name erased.'); });

  // ---------- Donor report ----------
  const reportData = async (c) => {
    const { funders, programmes } = await lists(c, true), period = c.q.period in PERIODS ? c.q.period : 'fy', [from, to] = range(period), org = c.user.org_id;
    const funder = funders.find((f) => f.id === c.q.funder), prog = programmes.find((p) => p.id === c.q.programme), args = [], more = [];
    if (funder) { args.push(funder.id); more.push(`and a.funder_id=$${args.length + 3}`); } if (prog) { args.push(prog.id); more.push(`and a.programme_id=$${args.length + 3}`); }
    const acts = await load(org, from, to, more.join(' '), args);
    return { funders, programmes, period, from, to, funder, prog, acts };
  };
  app.get('/report', role('coordinator'), async (c) => {
    const d = await reportData(c), s = summarise(d.acts), org = c.user.org_id, showKids = !d.prog || d.prog.kind === 'teaching';
    const [kidsN, lv, money] = await Promise.all([showKids ? uniqueLearners(org, d.from, d.to, d.funder?.id) : 0, showKids && !d.funder ? levelsOf(org, d.to) : [], d.funder ? db.one('select coalesce(sum(spend),0) n from activities where funder_id=$1 and deleted_at is null', [d.funder.id]) : null]);
    const p = progress(lv), first = d.acts.at(-1)?.date, last = d.acts[0]?.date, qs = new URLSearchParams(c.q);
    const table = (rows, head) => html`<table><thead><tr><th>${head}</th><th>Reached</th><th>Spent</th><th>Each</th></tr></thead><tbody>${rows.map((r) => html`<tr><td>${r.name}${!['people', 'children'].includes(r.unit) && html` <small>(${UNITS[r.unit]})</small>`}</td><td>${num(r.reached)}</td><td>${rupees(r.spend)}</td><td>${r.each == null || !r.spend ? '–' : rupees(+r.each.toFixed(r.each < 100 ? 1 : 0))}</td></tr>`)}</tbody></table>`;
    const levels = (k, label) => p[k].twice > 0 && html`<h3>${label}</h3><p>${p[k].up} of ${p[k].twice} children moved up at least one level${p[k].down ? `; ${p[k].down} moved down` : ''}.</p><table><thead><tr><th>Level</th><th>First test</th><th>Latest test</th></tr></thead><tbody>${LEVELS[k].map((l, i) => html`<tr><td>${l}</td><td>${p[k].first[i]}</td><td>${p[k].latest[i]}</td></tr>`)}</tbody></table>`;
    return page(c, 'Donor report', html`<div class="wrap pad"><div class="noprint"><div class="head"><h1>Donor report</h1><p class="actions"><button data-print>Print or save as PDF</button><a class="btn quiet" href="/report.csv?${qs}">Spreadsheet</a></p></div>
${picker(c, [['period', 'Period', Object.entries(PERIODS), d.period], ['funder', 'Paid for by', [['', 'All money'], ...d.funders.map((f) => [f.id, f.name])], d.funder?.id ?? ''], ['programme', 'Programme', [['', 'All programmes'], ...d.programmes.map((x) => [x.id, x.name])], d.prog?.id ?? '']])}</div>
<article class="paper"><h1>${c.user.org}: ${d.funder ? `report for ${d.funder.name}` : 'impact report'}</h1>${d.acts.length ? html`<p class="sub">${day(first)} to ${day(last)}${d.prog ? `, ${d.prog.name} only` : ''}</p>
<dl class="figures"><div><dt>People reached</dt><dd>${num(s.reached)}</dd></div>${kidsN > 0 && html`<div><dt>Children in class</dt><dd>${num(kidsN)}</dd></div>`}<div><dt>Money spent</dt><dd>${rupees(Math.round(s.spend))}</dd></div><div><dt>Volunteer hours</dt><dd>${num(s.hours)}</dd></div>${s.others.map((o) => html`<div><dt>${o.unit === 'animals' ? 'Animals helped' : 'Items given'}</dt><dd>${num(o.reached)}</dd></div>`)}</dl>
${money && html`<h2>Your donation</h2><p>Received ${rupees(d.funder.received)}. Spent so far ${rupees(money.n)}. ${d.funder.received >= money.n ? `Left ${rupees(d.funder.received - money.n)}.` : `Overspent by ${rupees(money.n - d.funder.received)}, paid from other funds.`}</p>`}
${(p.reading.twice > 0 || p.maths.twice > 0) && html`<h2>What children learned</h2>${levels('reading', 'Reading')}${levels('maths', 'Maths')}<p class="soft">Every child tested at least twice, across all classes, up to ${day(d.to ?? today())}. Attendance alone does not prove we caused the change.</p>`}
<h2>Programmes</h2>${table(s.programmes, 'Programme')}${s.places.length > 0 && html`<h2>Places</h2>${table(s.places, 'Place')}`}
<h2>How we know</h2><p>${s.methods.filter((m) => m.share > 0).map((m) => `${METHODS[m.method]} ${pct(m.share)}`).join(', ')} of people reached. A second person checked entries covering ${pct(s.checked)}.</p><p>People reached is total attendance, so someone who came twice counts twice.${kidsN ? ' Children in class are counted once each, from the register.' : ''}</p>
<p class="soft">Prepared on ${day(today())} from ${c.user.org}'s own records. Not audited.${c.user.contact ? ` Questions: ${c.user.contact}` : ''}</p>` : html`<p>Nothing was logged for this choice. Change the period, donor or programme.</p>`}</article></div>`);
  });
  const sheet = (acts) => csv([['Date', 'Programme', 'Place', 'Reached', 'Unit', 'How counted', 'Volunteers', 'Hours each', 'Money spent', 'Funder', 'Status', 'Logged by', 'Checked by', 'Notes', 'Evidence'], ...acts.map((a) => [a.date, a.programme, a.place, a.reached, UNITS[a.unit], METHODS[a.method], a.volunteers, a.hours, a.spend, a.funder ?? '', STATUS[a.status], a.creator ?? '', a.checker ?? '', a.notes, a.evidence])]);
  app.get('/report.csv', role('coordinator'), async (c) => { await audit(c, 'Downloaded a report spreadsheet'); return { file: `\uFEFF${sheet((await reportData(c)).acts)}`, type: 'text/csv; charset=utf-8', name: `activities-${today()}.csv` }; });

  // ---------- Public page ----------
  app.get('/impact/:slug', async (c) => {
    const o = await db.one('select * from orgs where slug=$1', [c.params.slug]);
    if (!o || (!o.public_on && c.user?.org_id !== o.id)) throw new Stop('This page is not public.', 404);
    const acts = (await load(o.id, null, null, `and a.status='checked'`)), s = summarise(acts), kidsN = (await db.one(`select count(distinct t.learner_id)::int n from attendance t join activities a on a.id=t.activity_id where a.org_id=$1 and a.deleted_at is null and a.status='checked'`, [o.id])).n, p = progress(await levelsOf(o.id, null));
    return page({ ...c, user: null, flash: '' }, `${o.name}: our impact`, html`<section class="hero"><div class="wrap"><p>${o.name}</p><h1>${num(s.reached)} people reached${kidsN ? `, ${plural(kidsN, 'child', 'children')} in class` : ''}</h1><p>${o.about}</p>${s.months.length > 1 && chart(s.months.slice(-24))}</div></section><div class="wrap pad">
${!o.public_on && html`<p class="alert">Preview. Only your team can see this until an admin turns it on in Settings.</p>`}<dl class="figures"><div><dt>Activities</dt><dd>${num(s.count)}</dd></div><div><dt>Volunteer hours</dt><dd>${num(s.hours)}</dd></div>${s.others.map((x) => html`<div><dt>${x.unit === 'animals' ? 'Animals helped' : 'Items given'}</dt><dd>${num(x.reached)}</dd></div>`)}${p.reading.twice > 4 && html`<div><dt>Children who moved up in reading</dt><dd>${p.reading.up} of ${p.reading.twice}</dd></div>`}</dl>
<h2>Programmes</h2>${s.programmes.map((x) => html`<div class="row"><p><b>${x.name}</b><span>${num(x.reached)} ${UNITS[x.unit]}</span></p></div>`)}<p class="soft">Only activities checked by a second person are shown. People reached is attendance, so repeat visits count again. Figures are the organisation's own and are not audited.${o.contact && ` Contact: ${o.contact}`}</p></div>`, { cls: 'plain' });
  });

  // ---------- More: settings, team, history, import, account ----------
  app.get('/more', signed, (c) => narrow(c, 'More', html`<ul class="links">${[['/report', 'Donor report', 'coordinator'], [`/impact/${c.user.slug}`, 'Public impact page', 'volunteer'], ['/team', 'Team and invites', 'admin'], ['/settings', 'Programmes, places, donors and settings', 'admin'], ['/import', 'Bring in a spreadsheet', 'admin'], ['/history', 'History of changes', 'admin'], ['/password', 'Change your password', 'volunteer'], ['/privacy', 'How data is handled', 'volunteer']].filter(([, , r]) => has(c.user, r)).map(([h, t]) => html`<li><a href="${h}">${t}</a></li>`)}</ul><p class="soft">Signed in as ${c.user.name}, ${c.user.role}.</p>${act('/logout', 'Sign out')}`));
  const settings = async (c) => {
    const { programmes, places, funders } = await lists(c, true), u = c.user;
    const block = (title, kind, rows, extra, add) => html`<section class="block"><h2>${title}</h2>${rows.map((r) => html`<details><summary>${r.name}${!r.active && html` <small>hidden</small>`}</summary><form method="post" action="/settings/${kind}/${r.id}"><label>Name<input name="name" value="${r.name}" required maxlength="80"></label>${extra(r)}<label class="tick"><input type="checkbox" name="active" value="1"${r.active ? raw(' checked') : ''}>Show in forms</label><button class="small">Save</button></form></details>`)}<details class="add"><summary>${add}</summary><form method="post" action="/settings/${kind}/new"><label>Name<input name="name" required maxlength="80"></label>${extra({})}<button class="small">Add</button></form></details></section>`;
    const sel = (name, label, opts, v) => html`<label>${label}<select name="${name}">${Object.entries(opts).map(([k, t]) => html`<option value="${k}"${k === v ? raw(' selected') : ''}>${t}</option>`)}</select></label>`;
    return narrow(c, 'Settings', html`${problems(c)}${block('Programmes', 'programmes', programmes, (p) => html`${sel('kind', 'Type', { outreach: 'Drive or event', teaching: 'Class with a register' }, p.kind)}${sel('unit', 'Counts', { people: 'People', children: 'Children', animals: 'Animals', items: 'Items' }, p.unit)}<label>Goal for the year, April to March<input name="goal" inputmode="numeric" value="${p.goal ?? ''}"></label>`, 'Add a programme')}
${block('Places', 'places', places, () => '', 'Add a place')}${block('Donors', 'funders', funders, (f) => html`<label>Money received in all (₹)<input name="received" inputmode="decimal" value="${f.received || ''}"></label>`, 'Add a donor')}
<section class="block"><h2>Organisation and public page</h2><form method="post" action="/settings">${field(c, 'name', 'Name', { value: u.org, required: true })}${field(c, 'about', 'One line about your work', { value: u.about, attrs: 'maxlength="200"' })}${field(c, 'contact', 'Public contact', { value: u.contact, hint: 'Shown on reports and the public page. Use an organisation address, not a personal one.' })}<label class="tick"><input type="checkbox" name="public_on" value="1"${u.public_on ? raw(' checked') : ''}>Let anyone with the link see the public impact page</label><p><a href="/impact/${u.slug}">See the page</a>. It shows checked totals only: no names, notes or donors.</p><button>Save</button></form></section>
<section class="block"><h2>Your data</h2><p class="actions"><a class="btn quiet" href="/export.json">Download everything</a><a class="btn quiet" href="/import">Bring in a spreadsheet</a></p><p class="soft">Download a copy every month and keep it somewhere safe.</p></section>`);
  };
  app.get('/settings', role('admin'), settings);
  app.post('/settings', role('admin'), form(settings, async (c) => { const n = text(c.body.name, 80); if (!n) throw new Invalid({ name: 'Enter a name.' }); await db.q('update orgs set name=$2,about=$3,contact=$4,public_on=$5 where id=$1', [c.user.org_id, n, text(c.body.about), text(c.body.contact, 120), !!c.body.public_on && !c.user.demo]); await audit(c, `Changed organisation settings; public page ${c.body.public_on ? 'on' : 'off'}`); return c.go('/settings', c.user.demo && c.body.public_on ? 'Saved. The public page stays off for sample data.' : 'Saved.'); }));
  app.post('/settings/:kind/:id', role('admin'), async (c) => {
    const { kind, id } = c.params, org = c.user.org_id, b = c.body, name = text(b.name, 80); if (!['programmes', 'places', 'funders'].includes(kind)) throw new Stop('Not found.', 404); if (!name) throw new Stop('Enter a name.');
    const row = id === 'new' ? null : await own(c, kind, id), extra = {};
    if (kind === 'programmes') { const g = number(b.goal); if (Number.isNaN(g) || !Number.isInteger(g) || g > 1e8) throw new Stop('The goal must be a whole number.'); Object.assign(extra, { kind: b.kind === 'teaching' ? 'teaching' : 'outreach', unit: b.unit in UNITS ? b.unit : 'people', goal: g || null }); }
    if (kind === 'funders') { const r = number(b.received); if (Number.isNaN(r) || r > 1e11) throw new Stop('Money received must be a number.'); extra.received = r; }
    const cols = Object.entries({ name, active: row ? !!b.active : true, ...extra });
    if (await db.one(`select 1 from ${kind} where org_id=$1 and lower(name)=lower($2) and id is distinct from $3::uuid`, [org, name, row?.id ?? null])) throw new Stop(`“${name}” is already on the list.`);
    if (row) await db.q(`update ${kind} set ${cols.map(([k], i) => `${k}=$${i + 2}`).join(',')} where id=$1`, [row.id, ...cols.map(([, v]) => v)]);
    else await db.q(`insert into ${kind}(org_id,${cols.map(([k]) => k).join(',')}) values($1,${cols.map((_, i) => `$${i + 2}`).join(',')})`, [org, ...cols.map(([, v]) => v)]);
    await audit(c, `${row ? 'Changed' : 'Added'} ${kind.slice(0, -1)}: ${name}`); return c.go('/settings', 'Saved.');
  });
  app.get('/export.json', role('admin'), async (c) => {
    const org = c.user.org_id, all = (t) => db.q(`select * from ${t} where org_id=$1`, [org]), out = { made: new Date().toISOString(), organisation: c.user.org };
    for (const t of ['programmes', 'places', 'funders', 'activities', 'learners', 'audit']) out[t] = await all(t);
    out.attendance = await db.q('select t.* from attendance t join activities a on a.id=t.activity_id where a.org_id=$1', [org]); out.levels = await levelsOf(org, null); out.team = await db.q('select id,name,login,role,active from users where org_id=$1', [org]);
    await audit(c, 'Downloaded everything'); return { file: JSON.stringify(out, null, 1), type: 'application/json', name: `tracker-backup-${today()}.json` };
  });
  const importPage = (c, done) => narrow(c, 'Bring in a spreadsheet', html`${done ?? html`<p>In Excel or Google Sheets, choose Download as CSV. The first row must have column names. Date, programme, place and number reached are needed; donor, money, volunteers, hours, how counted and notes are used if present.</p>`}${problems(c)}<form method="post" id="import"><p class="field"><label for="file">CSV file</label><input type="file" id="file" accept=".csv,text/csv"></p><p class="field"><label for="f-csv">Or paste the rows here</label><textarea id="f-csv" name="csv" rows="6"></textarea></p><button>Bring in</button></form><p class="soft">Dates like 9/4/2026 are read day first. Everything arrives as “waiting to be checked”. Rows already here (same date, programme, place and number) are skipped.</p>`);
  app.get('/import', role('admin'), (c) => importPage(c));
  app.post('/import', role('admin'), form((c) => importPage(c), async (c) => {
    if (!text(c.body.csv, 10)) throw new Invalid({ _: 'Choose a file or paste some rows.' });
    const { good, bad } = readSheet(String(c.body.csv)), org = c.user.org_id; if (good.length > 5000) throw new Stop('Bring in 5,000 rows at a time.'); let added = 0;
    await db.tx(async (t) => {
      const ids = new Map(), idOf = async (table, name) => { const k = `${table}:${name.toLowerCase()}`; if (!ids.has(k)) ids.set(k, (await t.one(`insert into ${table}(org_id,name) values($1,$2) on conflict (org_id, lower(name)) do update set active=true returning id`, [org, name])).id); return ids.get(k); };
      for (const e of good) {
        const p = await idOf('programmes', e.programme), l = await idOf('places', e.place), f = e.funder ? await idOf('funders', e.funder) : null;
        const r = await t.q(`insert into activities(id,org_id,date,programme_id,place_id,funder_id,reached,method,volunteers,hours,spend,notes,created_by) select $1::uuid,$2::uuid,$3::date,$4::uuid,$5::uuid,$6::uuid,$7::int,$8::text,$9::int,$10::numeric,$11::numeric,$12::text,$13::uuid where not exists(select 1 from activities where org_id=$2 and date=$3 and programme_id=$4 and place_id=$5 and reached=$7 and deleted_at is null) returning id`, [randomUUID(), org, e.date, p, l, f, e.reached, e.method === 'register' ? 'signin' : e.method, e.volunteers, e.hours, e.spend, e.notes, c.user.id]);
        added += r.length;
      }
      await audit(c, `Brought in ${plural(added, 'activity', 'activities')} from a spreadsheet`, t);
    });
    return importPage({ ...c, form: null }, html`<p class="flash">${plural(added, 'activity', 'activities')} added.${good.length - added ? ` ${good.length - added} were already here.` : ''}</p>${bad.length > 0 && html`<h2>${plural(bad.length, 'row')} left out</h2><ul>${bad.slice(0, 50).map((b) => html`<li>Row ${b.row}: ${b.why}</li>`)}</ul>`}<p><a class="btn" href="/activities">See activities</a></p>`);
  }));

  const teamPage = async (c, made) => {
    const team = await db.q('select id,name,login,role,active,seen_at from users where org_id=$1 order by active desc, name', [c.user.org_id]);
    return narrow(c, 'Team', html`${made && html`<section class="made"><h2>${made.title}</h2><p>Copy it now. It is not shown again.</p><input readonly value="${made.url}" id="made" aria-label="Link"><p class="actions"><button data-copy="made">Copy link</button><a class="btn quiet" href="${whatsapp('', made.message)}" target="_blank" rel="noopener">Send on WhatsApp</a></p></section>`}
<section class="block"><h2>Invite people</h2><form method="post" action="/team/invite">${field(c, 'role', 'They will be a', { options: Object.entries(ROLES) })}${field(c, 'uses', 'Link works for', { options: [['1', '1 person'], ['5', '5 people'], ['25', '25 people']] })}<button>Make an invite link</button></form><p class="soft">Links stop working after 7 days.</p></section>
<h2>People</h2><ul class="people">${team.map((u) => html`<li><p><b>${u.name}</b>${!u.active && ' (removed)'}<br><small>${u.role}${u.seen_at ? `, last signed in ${when(u.seen_at)}` : ''}</small></p>${u.id !== c.user.id && html`<details><summary>Change</summary>${u.active && html`<form method="post" action="/team/${u.id}/role"><label>Role<select name="role">${Object.keys(ROLES).map((r) => html`<option${r === u.role ? raw(' selected') : ''}>${r}</option>`)}</select></label><button class="small">Save role</button></form>${act(`/team/${u.id}/reset`, 'Make a password reset link')}`}${act(`/team/${u.id}/active`, u.active ? 'Remove access' : 'Give access back', { cls: u.active ? 'danger' : 'quiet', ask: u.active ? `Remove ${u.name}'s access? Their entries stay.` : null })}</details>`}</li>`)}</ul>`);
  };
  app.get('/team', role('admin'), (c) => teamPage(c));
  const makeLink = async (c, { role: r = null, user = null, uses = 1, days }) => { const t = token(); await db.q('insert into links(id,org_id,role,user_id,uses_left,expires_at,created_by) values($1,$2,$3,$4,$5,now()+make_interval(days=>$6),$7)', [sha(t), c.user.org_id, r, user, uses, days, c.user.id]); return `${c.origin}/join/${t}`; };
  app.post('/team/invite', role('admin'), async (c) => { if (c.user.demo) throw new Stop('Invites are off in the sample organisation.'); const r = c.body.role in ROLES ? c.body.role : 'volunteer', uses = r === 'admin' ? 1 : [1, 5, 25].includes(+c.body.uses) ? +c.body.uses : 1, url = await makeLink(c, { role: r, uses, days: 7 }); await audit(c, `Made an invite link for ${plural(uses, r)}`); return teamPage(c, { title: 'Invite link ready', url, message: `Join ${c.user.org} on our activity tracker: ${url}` }); });
  const mate = async (c) => { const u = await own(c, 'users', c.params.id); if (u.id === c.user.id) throw new Stop('Ask another admin to change your own access.'); return u; };
  app.post('/team/:id/role', role('admin'), async (c) => { const u = await mate(c); if (!(c.body.role in ROLES)) throw new Stop('Choose a role.'); await db.q('update users set role=$2 where id=$1', [u.id, c.body.role]); await audit(c, `${u.name} is now ${c.body.role}`); return c.go('/team', 'Role changed.'); });
  app.post('/team/:id/reset', role('admin'), async (c) => { const u = await mate(c); if (c.user.demo) throw new Stop('Reset links are off in the sample organisation.'); const url = await makeLink(c, { user: u.id, days: 1 }); await audit(c, `Made a password reset link for ${u.name}`); return teamPage(c, { title: `Reset link for ${u.name}`, url, message: `Choose a new password here. The link works once, for a day: ${url}` }); });
  app.post('/team/:id/active', role('admin'), async (c) => { const u = await mate(c); await db.q('update users set active=not active where id=$1', [u.id]); if (u.active) await db.q('delete from sessions where user_id=$1', [u.id]); await audit(c, `${u.active ? 'Removed' : 'Restored'} access for ${u.name}`); return c.go('/team', u.active ? 'Access removed.' : 'Access restored.'); });
  app.get('/history', role('admin'), async (c) => { const [rows, gone] = await Promise.all([db.q('select * from audit where org_id=$1 order by id desc limit 200', [c.user.org_id]), db.q('select a.id,a.date,a.reached,p.name from activities a join programmes p on p.id=a.programme_id where a.org_id=$1 and a.deleted_at is not null order by a.deleted_at desc limit 50', [c.user.org_id])]);
    return narrow(c, 'History', html`${gone.length > 0 && html`<h2>Deleted activities</h2><ul class="people">${gone.map((g) => html`<li><p>${g.name}, ${day(g.date)}, ${g.reached} reached</p>${act(`/activities/${g.id}/restore`, 'Bring back')}</li>`)}</ul>`}<h2>Last 200 changes</h2><ul class="log">${rows.map((r) => html`<li><b>${r.who}</b> ${r.what} <small>${when(r.at)}</small></li>`)}</ul>`); });
  const pwPage = (c) => narrow(c, 'Change password', html`${problems(c)}<form method="post">${field(c, 'old', 'Current password', { type: 'password', attrs: 'autocomplete="current-password"', required: true })}${field(c, 'password', 'New password', { type: 'password', attrs: 'autocomplete="new-password"', required: true, hint: 'At least 10 characters.' })}<button>Change password</button></form>`);
  app.get('/password', signed, pwPage);
  app.post('/password', signed, form(pwPage, async (c) => { const k = `pw:${c.user.id}`; if (await limited(db, k, 8)) throw new Stop('Too many attempts. Wait 15 minutes.', 429); const u = await db.one('select pass from users where id=$1', [c.user.id]); if (!(await checkPassword(text(c.body.old), u.pass))) { await attempt(db, k); throw new Invalid({ old: 'That is not your current password.' }); } const w = checkNewPassword(c.body.password); if (w) throw new Invalid({ password: w }); await db.q('update users set pass=$2 where id=$1', [c.user.id, await hashPassword(c.body.password)]); await db.q('delete from sessions where user_id=$1', [c.user.id]); await c.signIn(c.user.id); return c.go('/more', 'Password changed. Other devices are signed out.'); }));
  app.get('/privacy', (c) => narrow(c, 'How data is handled', html`<p>This tracker holds activity records, team accounts and a register of learners.</p><h2>Children</h2><p>A child's name is kept only after a parent or guardian agrees, and we record how they agreed. Otherwise the child has only a code. Names never appear in donor reports or on the public page. A coordinator can erase a name at any time.</p><h2>Who can see what</h2><p>Only invited team members can sign in. Every change is recorded with the person's name and the time.</p><h2>Where it is kept</h2><p>Data is stored in a database in Singapore and travels over an encrypted connection. There are no adverts or tracking, and nothing is sold.</p><h2>Asking about your data</h2><p>To see, correct or erase what is held about you or your child, contact the organisation that added it.</p>`));
  return app;
}
