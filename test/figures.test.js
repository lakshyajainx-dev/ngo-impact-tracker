import test from 'node:test';
import assert from 'node:assert/strict';
import { range, summarise, progress } from '../src/figures.js';
import { parseDate, number, method, readSheet } from '../src/import.js';
import { cleanLogin, csv, esc, html, isDate } from '../src/core.js';

const a = (o) => ({ date: '2026-05-01', programme: 'Classes', place: 'X', unit: 'people', reached: 10, method: 'register', status: 'checked', spend: 100, volunteers: 2, hours: 3, ...o });
test('financial year runs April to March', () => {
  assert.deepEqual(range('fy', '2026-12-30'), ['2026-04-01', '2026-12-30']);
  assert.deepEqual(range('fy', '2027-03-31'), ['2026-04-01', '2027-03-31']);
  assert.deepEqual(range('lastfy', '2027-04-01'), ['2026-04-01', '2027-03-31']);
  assert.deepEqual(range('12m', '2026-12-30'), ['2025-12-31', '2026-12-30']);
  assert.deepEqual(range('all'), [null, null]);
});
test('animals are never added to people', () => {
  const s = summarise([a(), a({ unit: 'animals', reached: 500, programme: 'Dogs' })]);
  assert.equal(s.reached, 10); assert.deepEqual(s.others, [{ unit: 'animals', reached: 500 }]); assert.equal(s.places[0].reached, 10); assert.equal(s.spend, 200); assert.equal(s.hours, 12);
});
test('trust shares are weighted by people, and quiet months show as zero', () => {
  const s = summarise([a({ reached: 30 }), a({ reached: 70, method: 'estimate', status: 'waiting', date: '2026-08-01' })]);
  assert.equal(s.named, 0.3); assert.equal(s.checked, 0.3);
  assert.deepEqual(s.months.map((m) => m.n), [30, 0, 0, 70]);
  assert.equal(summarise([]).named, 0);
});
test('progress needs two tests and reports falls as well as rises', () => {
  const l = (id, level, date) => ({ learner_id: id, subject: 'reading', level, date }), p = progress([l(1, 3, '2026-06-01'), l(1, 1, '2026-01-01'), l(2, 2, '2026-01-01'), l(2, 1, '2026-06-01'), l(3, 4, '2026-01-01')]).reading;
  assert.deepEqual([p.tested, p.twice, p.up, p.down], [3, 2, 1, 1]); assert.deepEqual(p.first, [0, 1, 1, 0, 0]); assert.deepEqual(p.latest, [0, 1, 0, 1, 0]);
});
test('spreadsheet values are read the Indian way and never guessed', () => {
  assert.equal(parseDate('9/4/2026'), '2026-04-09'); assert.equal(parseDate('31/02/2026'), null);
  assert.equal(number('₹1,20,000'), 120000); assert.ok(Number.isNaN(number('about 40'))); assert.equal(method('??'), 'estimate');
  const r = readSheet('Date,Event,Venue,Participants,Cost\n9/4/2026,Class,Hall,12,"1,200"\nsoon,Class,Hall,5,\n1/4/2026,Class,Hall,many,\n1/1/2030,Class,Hall,4,', '2026-12-30');
  assert.equal(r.good.length, 1); assert.equal(r.good[0].spend, 1200); assert.deepEqual(r.bad.map((b) => b.row), [3, 4, 5]);
  assert.throws(() => readSheet('a,b\n1,2'), /Could not find a column/);
});
test('text can never become code, and spreadsheets cannot run formulas', () => {
  assert.equal(String(html`<p title="${'"><script>'}">${'<b>&'}</p>`), '<p title="&quot;&gt;&lt;script&gt;">&lt;b&gt;&amp;</p>');
  assert.equal(esc("'"), '&#39;'); assert.equal(csv([['=1+1', -5, 'a,"b"']]), `'=1+1,-5,"a,""b"""\r\n`);
});
test('logins and dates', () => {
  assert.equal(cleanLogin('98765 43210'), '919876543210'); assert.equal(cleanLogin('+91 98765-43210'), '919876543210'); assert.equal(cleanLogin('09876543210'), '919876543210');
  assert.equal(cleanLogin(' A@B.co '), 'a@b.co'); assert.equal(cleanLogin('12345'), null); assert.equal(isDate('2026-02-30'), false);
});
