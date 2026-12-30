// Spreadsheet import. Bad rows are reported by row number, never guessed.
import { METHODS } from './figures.js';
import { Stop, today } from './core.js';

export function parseDate(t) {
  const s = String(t ?? '').trim(); let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/), p = m && [+m[1], +m[2], +m[3]];
  if (!p) { m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); p = m && [+m[3], +m[2], +m[1]]; } // day first, as in India
  if (!p) return null;
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2] ? d.toISOString().slice(0, 10) : null;
}
/** "₹1,200" -> 1200, "" -> 0, "abc" -> NaN */
export function number(t) { const s = String(t ?? '').replace(/₹|rs\.?|inr|,|\s/gi, ''); return s === '' ? 0 : /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN; }
export function method(t) {
  const s = String(t ?? '').toLowerCase();
  if (s in METHODS) return s;
  return /regist|attend/.test(s) ? 'register' : /sign/.test(s) ? 'signin' : /head|count/.test(s) ? 'headcount' : 'estimate'; // the weakest claim is the safe default
}
export function parseCSV(t) {
  const rows = [], s = t.replace(/^\uFEFF/, ''); let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (q) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i += 1; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"' && cell === '') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i += 1; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
const NAMES = {
  date: ['date', 'activitydate', 'eventdate', 'day'], programme: ['programme', 'program', 'project', 'activity', 'event', 'campaign'],
  place: ['place', 'location', 'venue', 'city', 'village', 'school', 'district'],
  reached: ['reached', 'peoplereached', 'people', 'participants', 'beneficiaries', 'attendees', 'attendance', 'children', 'students'],
  method: ['howcounted', 'method', 'countmethod'], funder: ['funder', 'donor', 'fundedby', 'sponsor'], volunteers: ['volunteers', 'noofvolunteers'], hours: ['hourseach', 'hours', 'duration'],
  spend: ['moneyspent', 'spend', 'spent', 'cost', 'amount', 'expense', 'expenses'], notes: ['notes', 'remarks', 'comments', 'description'],
};
export function readSheet(csvText, now = today()) {
  const [head, ...rows] = parseCSV(csvText);
  if (!head) throw new Stop('This file is empty.');
  const plain = head.map((h) => h.toLowerCase().replace(/[^a-z]/g, '')), at = {};
  for (const [f, names] of Object.entries(NAMES)) { const i = names.map((n) => plain.indexOf(n)).find((x) => x >= 0 && !Object.values(at).includes(x)); if (i !== undefined) at[f] = i; }
  const missing = ['date', 'programme', 'place', 'reached'].filter((f) => !(f in at));
  if (missing.length) throw new Stop(`Could not find a column for: ${missing.join(', ')}. The first row must hold column names.`);
  const good = [], bad = [];
  rows.forEach((r, i) => {
    const v = Object.fromEntries(Object.entries(at).map(([f, c]) => [f, (r[c] ?? '').trim().replace(/^'(?=[=+\-@])/, '')]));
    const e = { date: parseDate(v.date), programme: (v.programme ?? '').slice(0, 80), place: (v.place ?? '').slice(0, 80), funder: (v.funder ?? '').slice(0, 80), reached: number(v.reached), volunteers: number(v.volunteers), hours: number(v.hours), spend: number(v.spend), method: method(v.method), notes: (v.notes ?? '').slice(0, 1000) };
    const why = !e.date ? 'date not understood' : e.date > now ? 'date is in the future' : !e.programme ? 'no programme' : !e.place ? 'no place' : v.reached === '' || !Number.isInteger(e.reached) || e.reached > 1e7 ? 'number reached is not a whole number' : [e.volunteers, e.hours, e.spend].some(Number.isNaN) || !Number.isInteger(e.volunteers) || e.volunteers > 1e5 || e.hours > 1000 || e.spend > 1e10 ? 'volunteers, hours or money is not a usable number' : '';
    if (why) bad.push({ row: i + 2, why }); else good.push(e);
  });
  return { good, bad };
}
