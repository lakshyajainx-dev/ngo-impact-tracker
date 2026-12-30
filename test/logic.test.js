import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../public/logic.js';
import { sample } from '../public/sample.js';

const T = '2026-12-30';
const make = (o = {}) => L.checkEntry({ date: '2026-12-01', programme: 'A', place: 'X', people: 10, spend: 100, volunteers: 2, hours: 3, method: 'signin', ...o }, T).value;

test('dates: ISO and day-first are read, impossible ones refused', () => {
  assert.equal(L.parseDate('2026-4-9'), '2026-04-09');
  assert.equal(L.parseDate('9/4/2026'), '2026-04-09');
  assert.equal(L.parseDate('31/02/2026'), null);
  assert.equal(L.parseDate('04/25/2026'), null);
  assert.equal(L.parseDate(''), null);
});

test('numbers: rupee signs and commas pass, words and negatives do not', () => {
  assert.equal(L.parseNumber('₹1,25,000'), 125000);
  assert.equal(L.parseNumber(''), 0);
  assert.ok(Number.isNaN(L.parseNumber('about 50')));
  assert.ok(Number.isNaN(L.parseNumber('-5')));
});

test('an activity needs a date, programme, place and people', () => {
  assert.deepEqual(Object.keys(L.checkEntry({}, T).errors).sort(), ['date', 'people', 'place', 'programme']);
  assert.ok(L.checkEntry({ date: '2027-01-01', programme: 'A', place: 'X', people: 1 }, T).errors.date);
  assert.ok(L.checkEntry({ date: T, programme: 'A', place: 'X', people: 1.5 }, T).errors.people);
  assert.equal(make({ people: 0 }).people, 0);
});

test('an unknown counting method falls back to the weakest claim', () => {
  assert.equal(make({ method: 'dunno' }).method, 'estimate');
  assert.equal(make({ method: 'Sign-in sheet' }).method, 'signin');
});

test('the Indian financial year runs April to March', () => {
  assert.deepEqual(L.periodRange('fy', '2026-03-31'), ['2025-04-01', '2026-03-31']);
  assert.deepEqual(L.periodRange('fy', '2026-04-01'), ['2026-04-01', '2026-04-01']);
  assert.deepEqual(L.periodRange('lastfy', T), ['2025-04-01', '2026-03-31']);
  assert.deepEqual(L.periodRange('12m', T), ['2025-12-31', T]);
});

test('totals, cost per person and months without activity', () => {
  const s = L.summarise([make({ date: '2026-10-05', people: 30, spend: 600 }), make({ people: 10, spend: 0, programme: 'B', method: 'estimate' })]);
  assert.equal(s.people, 40);
  assert.equal(s.perPerson, 15);
  assert.equal(s.volunteerHours, 12);
  assert.deepEqual(s.months, [{ month: '2026-10', people: 30 }, { month: '2026-11', people: 0 }, { month: '2026-12', people: 10 }]);
  assert.equal(s.methods.find((m) => m.method === 'signin').share, 0.75);
});

test('no people means no cost per person, not infinity', () => {
  assert.equal(L.summarise([]).perPerson, null);
  assert.equal(L.summarise([make({ people: 0 })]).programmes[0].perPerson, null);
});

test('filters combine', () => {
  const all = [make(), make({ programme: 'B', notes: 'Rainy day' }), make({ date: '2025-05-01' })];
  assert.equal(L.pick(all, { period: 'fy' }, T).length, 2);
  assert.equal(L.pick(all, { programme: 'B', q: 'rainy' }, T).length, 1);
});

test('CSV survives a round trip with commas, quotes and line breaks', () => {
  const e = make({ notes: 'Said "thanks", then\nleft', programme: '=SUM(A1)' });
  const csv = L.toCSV([e]);
  assert.ok(csv.includes("'=SUM(A1)"));
  const back = L.fromCSV(csv, T).entries[0];
  assert.deepEqual({ ...back, updatedAt: 0 }, { ...e, updatedAt: 0 });
});

test('a spreadsheet with its own headings imports, and bad rows are named', () => {
  const r = L.fromCSV('Event Date,Project,Location,Beneficiaries,Amount\n9/4/2026,Camp,Pilani,"1,200",₹500\n,Camp,Pilani,4,0\n', T);
  assert.equal(r.entries[0].people, 1200);
  assert.equal(r.entries[0].date, '2026-04-09');
  assert.equal(r.problems[0].row, 3);
  assert.throws(() => L.fromCSV('Name,Phone\na,b', T), /Could not find/);
});

test('merge: newest edit wins and deleted activities stay deleted', () => {
  const a = { ...make({ id: 'a' }), updatedAt: 5 };
  const b = { ...make({ id: 'b' }), updatedAt: 5 };
  const cur = { org: 'O', entries: [a], deleted: { b: 9 } };
  const r = L.merge(cur, { entries: [{ ...a, people: 99, updatedAt: 6 }, b, { ...make({ id: 'c' }), updatedAt: 1 }], deleted: {} });
  assert.equal(r.added, 1);
  assert.equal(r.updated, 1);
  assert.equal(r.state.entries.find((e) => e.id === 'a').people, 99);
  assert.ok(!r.state.entries.some((e) => e.id === 'b'));
  assert.equal(L.merge(cur, { entries: [], deleted: { a: 7 } }).state.entries.length, 0);
});

test('backup: refuses other files, skips broken activities', () => {
  assert.throws(() => L.readBackup('{}'), /not a backup/);
  assert.throws(() => L.readBackup('hello'), /not a backup/);
  const r = L.readBackup(JSON.stringify({ app: 'ngo-impact-tracker', org: 'O', entries: [make(), { date: 'x' }, null] }), T);
  assert.equal(r.entries.length, 1);
  assert.equal(r.skipped, 2);
});

test('every sample activity is valid', () => {
  for (const e of sample()) assert.ok(L.checkEntry(e).value, e.id);
});
