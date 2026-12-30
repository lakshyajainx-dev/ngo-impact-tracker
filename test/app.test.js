import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { start } from '../server.js';
import { sha, today } from '../src/core.js';
import { browser } from './browser.js';

process.env.SETUP_CODE_SHA256 = sha('test-setup-code');
const PW = 'three plain words'; let s, db, admin, coord, vol, prog, teach;
const join = async (role, login) => {
  const r = await admin.post('/team/invite', { role, uses: '1' }), url = r.text.match(/\/join\/[\w-]+/)[0], b = browser(s.port);
  const j = await b.post(url, { name: `Test ${role}`, login, password: PW }); assert.equal(j.status, 303, j.text.slice(-600)); return Object.assign(b, { url });
};
const entry = (o = {}) => ({ id: randomUUID(), date: today(), programme: prog, place: 'Hall', reached: '20', method: 'headcount', volunteers: '2', hours: '3', spend: '₹1,500', notes: '', ...o });
before(async () => {
  s = await start(0, 'memory://'); db = s.db; admin = browser(s.port);
  assert.match((await admin.post('/start', { code: 'wrong', org: 'X', name: 'Test Admin', login: '9000000001', password: PW })).text, /setup code is not right/);
  assert.equal((await admin.post('/start', { code: 'test-setup-code', org: 'Test Org', name: 'Test Admin', login: '9000000001', password: PW })).status, 303);
  coord = await join('coordinator', '9000000002'); vol = await join('volunteer', 'vol@example.org');
  prog = (await db.one(`select id from programmes where kind='outreach' and unit='people'`)).id; teach = (await db.one(`select id from programmes where kind='teaching'`)).id;
});
after(async () => { s.server.close(); s.server.closeAllConnections(); await db.close(); });
const last = () => db.one('select * from activities order by created_at desc limit 1');

test('setup works once, invite links work once', async () => {
  const b = browser(s.port);
  assert.equal((await b.post('/start', { code: 'test-setup-code', org: 'Y', name: 'Late Admin', login: '9000000009', password: PW })).status, 400);
  assert.equal((await b.get(vol.url)).status, 410);
});
test('signed-out visitors see nothing, other sites cannot send changes', async () => {
  const b = browser(s.port);
  for (const p of ['/log', '/activities', '/learners', '/report', '/settings', '/team', '/export.json', '/history', '/report.csv']) assert.match((await b.get(p)).to, /^\/login/);
  assert.equal((await admin.post('/log', entry(), { origin: 'https://evil.example' })).status, 403);
  assert.equal((await admin.post('/logout', {}, { origin: 'null' })).status, 403);
});
test('roles hold', async () => {
  for (const p of ['/report', '/settings', '/team', '/export.json', '/history', '/import', '/learners/new']) assert.equal((await vol.get(p)).status, 403, p);
  for (const p of ['/settings', '/team', '/export.json']) assert.equal((await coord.get(p)).status, 403, p);
  assert.equal((await coord.post('/team/invite', { role: 'admin' })).status, 403);
  for (const p of ['/', '/log', '/activities', '/learners', '/learners/test', '/more', '/password']) assert.equal((await vol.get(p)).status, 200, p);
  for (const p of ['/', '/report', '/settings', '/team', '/history', '/import', '/learners/new']) assert.equal((await admin.get(p)).status, 200, p);
});
test('log, check by someone else, edit goes back to waiting', async () => {
  const e = entry({ notes: '<script>alert(1)</script>' });
  assert.equal((await vol.post('/log', e)).status, 303);
  assert.equal((await vol.post('/log', e)).status, 303);
  assert.equal((await db.one('select count(*)::int n from activities where id=$1', [e.id])).n, 1, 'the same entry sent twice is kept once');
  assert.ok(!(await admin.get('/activities')).text.includes('<script>alert'));
  assert.equal((await vol.post(`/activities/${e.id}/check`)).status, 403);
  assert.equal((await coord.post(`/activities/${e.id}/check`)).status, 303);
  assert.equal((await vol.post(`/activities/${e.id}/edit`, entry({ reached: '900' }))).status, 403, 'a volunteer cannot change a checked entry');
  assert.equal((await coord.post(`/activities/${e.id}/edit`, entry({ reached: '25' }))).status, 303);
  const a = await db.one('select * from activities where id=$1', [e.id]); assert.equal(a.status, 'waiting'); assert.equal(a.reached, 25); assert.equal(a.spend, 1500);
  await coord.post('/log', entry()); assert.equal((await coord.post(`/activities/${(await last()).id}/check`)).status, 403, 'nobody checks their own entry');
});
test('bad entries are refused and what was typed is kept', async () => {
  const r = await vol.post('/log', entry({ date: '2999-01-01', reached: 'lots', evidence: 'javascript:alert(1)', place: 'My typed place' }));
  assert.equal(r.status, 422); assert.match(r.text, /after they happen/); assert.match(r.text, /whole number/); assert.match(r.text, /https:\/\//); assert.match(r.text, /My typed place/);
  assert.match((await vol.post('/log', entry({ reached: '' }))).text, /Zero is fine/);
});
test('register counts children, names need consent, erasing keeps totals', async () => {
  assert.equal((await coord.post('/learners/new', { grp: 'A', name: 'Asha' })).status, 422);
  for (const n of ['Asha', '']) assert.equal((await coord.post('/learners/new', { grp: 'A', name: n, ...(n && { consent: '1', consent_how: 'Form' }) })).status, 303);
  const kids = await db.q('select id from learners order by code');
  assert.equal((await vol.post('/log', [...Object.entries(entry({ programme: teach, reached: '99' })), ...kids.map((k) => ['present', k.id])])).status, 303);
  const a = await last(); assert.equal(a.reached, 2, 'ticks win over a typed number'); assert.equal(a.method, 'register');
  assert.equal((await vol.post('/log', entry({ programme: teach, method: 'register' }))).status, 422, 'cannot claim a register without names');
  assert.equal((await coord.post(`/learners/${kids[0].id}/forget`)).status, 303);
  assert.equal((await db.one('select name from learners where id=$1', [kids[0].id])).name, ''); assert.equal((await db.one('select count(*)::int n from attendance')).n, 2);
  assert.equal((await vol.post('/learners/test', { subject: 'reading', date: today(), [`k-${kids[0].id}`]: '2' })).status, 303);
  assert.equal((await db.one('select level from levels')).level, 2);
});
test('sample and real organisations never mix', async () => {
  const guest = browser(s.port); assert.equal((await guest.post('/sample')).status, 303);
  assert.match((await guest.get('/')).text, /Sample organisation/);
  const real = await db.one(`select a.id from activities a join orgs o on o.id=a.org_id where not o.demo limit 1`), kid = await db.one(`select l.id from learners l join orgs o on o.id=l.org_id where not o.demo limit 1`), user = await db.one(`select u.id from users u join orgs o on o.id=u.org_id where not o.demo limit 1`);
  assert.equal((await guest.get(`/activities/${real.id}/edit`)).status, 404); assert.equal((await guest.post(`/activities/${real.id}/delete`)).status, 404); assert.equal((await guest.post(`/activities/${real.id}/check`)).status, 404);
  assert.equal((await guest.get(`/learners/${kid.id}`)).status, 404); assert.equal((await guest.post(`/team/${user.id}/reset`)).status, 404); assert.equal((await guest.post(`/settings/programmes/${prog}`, { name: 'x' })).status, 404);
  assert.equal((await guest.post('/log', entry())).status, 422, 'cannot use another organisation\'s programme');
  assert.ok(!(await guest.get('/export.json')).text.includes('Test Admin')); assert.equal((await guest.post('/team/invite', { role: 'admin' })).status, 400);
  for (const p of ['/', '/?period=all', '/report', '/report?period=all', '/activities', '/learners', '/learners/test', '/settings', '/team', '/history']) assert.equal((await guest.get(p)).status, 200, p);
  assert.ok(!(await admin.get('/activities?n=5000')).text.includes('Ward 4'));
});
test('public page is off by default and shows checked totals only', async () => {
  const b = browser(s.port); assert.equal((await b.get('/impact/test-org')).status, 404);
  await admin.post('/settings', { name: 'Test Org', about: '', contact: '', public_on: '1' });
  const e = entry({ reached: '7777', notes: 'secret note' }); await vol.post('/log', e);
  assert.ok(!(await b.get('/impact/test-org')).text.includes('7,777')); await coord.post(`/activities/${e.id}/check`);
  const t = (await b.get('/impact/test-org')).text; assert.ok(t.includes('7,777')); assert.ok(!t.includes('secret note'));
});
test('import skips repeats and reports bad rows', async () => {
  const text = 'Date,Programme,Place,Reached,Donor\n1/5/2026,Health camp,Village A,40,Donor A\nbad,Health camp,Village A,40,';
  const r = await admin.post('/import', { csv: text }); assert.match(r.text, /1 activity added/); assert.match(r.text, /Row 3: date not understood/);
  assert.match((await admin.post('/import', { csv: text })).text, /0 activities added. 1 were already here/);
});
test('removing access signs the person out; reset links change the password once', async () => {
  const u = await db.one(`select id from users where login='vol@example.org'`), r = await admin.post(`/team/${u.id}/reset`), url = r.text.match(/\/join\/[\w-]+/)[0], b = browser(s.port);
  assert.equal((await b.post(url, { password: 'short' })).status, 422); assert.equal((await b.post(url, { password: 'a brand new one' })).status, 303);
  assert.match((await vol.get('/log')).to, /login/, 'old sessions end'); assert.equal((await b.get('/log')).status, 200); assert.equal((await browser(s.port).get(url)).status, 410);
  await admin.post(`/team/${u.id}/active`); assert.match((await b.get('/log')).to, /login/);
  assert.equal((await browser(s.port).post('/login', { login: 'vol@example.org', password: 'a brand new one' })).status, 422);
  const me = await db.one(`select id from users where login='919000000001'`); assert.equal((await admin.post(`/team/${me.id}/active`)).status, 400);
});
test('password guessing is stopped; redirects stay on this site', async () => {
  const b = browser(s.port); assert.equal((await b.post('/login', { login: '9000000002', password: PW, next: '//evil.example' })).to, '/');
  for (let i = 0; i < 8; i += 1) await b.post('/login', { login: '9000000002', password: 'wrong guess here' });
  assert.match((await b.post('/login', { login: '9000000002', password: PW })).text, /Too many attempts/);
});
test('samples are really deleted after a day, and nothing else is', async () => {
  await db.q(`update orgs set created_at=now()-interval '25 hours'`); await browser(s.port).get('/');
  assert.deepEqual((await db.q('select name from orgs')).map((o) => o.name), ['Test Org']);
});
