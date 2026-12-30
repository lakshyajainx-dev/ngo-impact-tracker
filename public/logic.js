// Pure functions: no page access, so every rule here is covered by test/logic.test.js.

export const METHODS = { signin: 'Sign-in sheet', headcount: 'Headcount', estimate: 'Estimate' };
export const PERIODS = {
  all: 'All time',
  fy: 'This financial year (from April)',
  lastfy: 'Last financial year',
  '12m': 'Last 12 months',
};

const pad = (n) => String(n).padStart(2, '0');
export const isoLocal = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const realDate = (y, m, d) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

/** Accepts 2026-04-09, 9/4/2026 and 09-04-2026. Slashed dates are read day first, as in India. */
export function parseDate(text) {
  const s = String(text ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let parts = m && [+m[1], +m[2], +m[3]];
  if (!parts) {
    m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    parts = m && [+m[3], +m[2], +m[1]];
  }
  if (!parts || !realDate(...parts)) return null;
  return `${parts[0]}-${pad(parts[1])}-${pad(parts[2])}`;
}

/** "₹1,200" -> 1200, "" -> 0, "abc" -> NaN */
export function parseNumber(text) {
  const s = String(text ?? '').replace(/₹|rs\.?|inr|,|\s/gi, '');
  if (s === '') return 0;
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

export function parseMethod(text) {
  const s = String(text ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (s.startsWith('sign') || s.startsWith('register') || s.startsWith('attendance')) return 'signin';
  if (s.startsWith('head') || s.startsWith('count')) return 'headcount';
  return 'estimate'; // the weakest claim is the safe default
}

/** Checks one activity. Returns { value } or { errors: {field: message} }. */
export function checkEntry(raw, today = isoLocal()) {
  const errors = {};
  const date = parseDate(raw.date);
  if (!date) errors.date = 'Enter a date, such as 09/04/2026.';
  else if (date > today) errors.date = 'This date is in the future. Log activities after they happen.';
  else if (date < '1950-01-01') errors.date = 'Check the year.';

  const programme = String(raw.programme ?? '').trim().slice(0, 80);
  if (!programme) errors.programme = 'Name the programme.';
  const place = String(raw.place ?? '').trim().slice(0, 80);
  if (!place) errors.place = 'Say where it happened.';

  const number = (key, label, { whole = false, max = 1e9 } = {}) => {
    const n = parseNumber(raw[key]);
    if (Number.isNaN(n)) errors[key] = `${label} must be a number, zero or more.`;
    else if (whole && !Number.isInteger(n)) errors[key] = `${label} must be a whole number.`;
    else if (n > max) errors[key] = `${label} looks too large. Check it.`;
    return n;
  };
  const people = number('people', 'People reached', { whole: true, max: 1e7 });
  if (!errors.people && String(raw.people ?? '').trim() === '') errors.people = 'Enter how many people were reached.';
  const volunteers = number('volunteers', 'Volunteers', { whole: true, max: 1e5 });
  const hours = number('hours', 'Hours each', { max: 1000 });
  const spend = number('spend', 'Money spent');

  if (Object.keys(errors).length) return { errors };
  return {
    value: {
      id: String(raw.id || '').slice(0, 64) || crypto.randomUUID(),
      date, programme, place, people, volunteers, hours,
      spend: Math.round(spend * 100) / 100,
      method: raw.method in METHODS ? raw.method : parseMethod(raw.method),
      notes: String(raw.notes ?? '').trim().slice(0, 500),
      updatedAt: Number(raw.updatedAt) || Date.now(),
    },
  };
}

/** First and last date of a period, or nulls for no limit. */
export function periodRange(period, today = isoLocal()) {
  const [y, m, d] = today.split('-').map(Number);
  const fy = m >= 4 ? y : y - 1;
  if (period === 'fy') return [`${fy}-04-01`, today];
  if (period === 'lastfy') return [`${fy - 1}-04-01`, `${fy}-03-31`];
  if (period === '12m') {
    const start = new Date(y - 1, m - 1, d + 1);
    return [isoLocal(start), today];
  }
  return [null, null];
}

export function pick(entries, { period = 'all', programme = '', q = '' } = {}, today = isoLocal()) {
  const [from, to] = periodRange(period, today);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return entries
    .filter((e) => (!from || e.date >= from) && (!to || e.date <= to))
    .filter((e) => !programme || e.programme === programme)
    .filter((e) => {
      const text = `${e.programme} ${e.place} ${e.notes} ${e.date}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.updatedAt - a.updatedAt));
}

const group = (entries, key) => {
  const map = new Map();
  for (const e of entries) {
    const g = map.get(key(e)) ?? { name: key(e), people: 0, activities: 0, spend: 0 };
    g.people += e.people;
    g.activities += 1;
    g.spend += e.spend;
    map.set(g.name, g);
  }
  return [...map.values()]
    .map((g) => ({ ...g, perPerson: g.people ? g.spend / g.people : null }))
    .sort((a, b) => b.people - a.people || a.name.localeCompare(b.name));
};

export function summarise(entries) {
  const sum = (f) => entries.reduce((t, e) => t + f(e), 0);
  const people = sum((e) => e.people);
  const spend = sum((e) => e.spend);
  const months = new Map();
  if (entries.length) {
    const dates = entries.map((e) => e.date.slice(0, 7)).sort();
    let [y, m] = dates[0].split('-').map(Number);
    const last = dates.at(-1);
    for (let key = dates[0]; key <= last; key = `${y}-${pad(m)}`) {
      months.set(key, 0);
      m += 1;
      if (m > 12) { m = 1; y += 1; }
    }
    for (const e of entries) months.set(e.date.slice(0, 7), months.get(e.date.slice(0, 7)) + e.people);
  }
  return {
    people, spend,
    activities: entries.length,
    volunteerHours: sum((e) => e.volunteers * e.hours),
    perPerson: people ? spend / people : null,
    programmes: group(entries, (e) => e.programme),
    places: group(entries, (e) => e.place),
    methods: Object.keys(METHODS).map((m) => {
      const n = sum((e) => (e.method === m ? e.people : 0));
      return { method: m, people: n, share: people ? n / people : 0 };
    }),
    months: [...months].map(([month, n]) => ({ month, people: n })),
  };
}

/** Joins a volunteer's file into this one. The newest edit wins; deleted activities stay deleted. */
export function merge(current, incoming) {
  const deleted = { ...current.deleted };
  for (const [id, at] of Object.entries(incoming.deleted ?? {})) deleted[id] = Math.max(deleted[id] ?? 0, Number(at) || 0);
  const byId = new Map(current.entries.map((e) => [e.id, e]));
  let added = 0, updated = 0;
  for (const e of incoming.entries) {
    const mine = byId.get(e.id);
    if ((deleted[e.id] ?? 0) >= e.updatedAt) continue;
    if (!mine) added += 1;
    else if (e.updatedAt > mine.updatedAt) updated += 1;
    else continue;
    byId.set(e.id, e);
  }
  const entries = [...byId.values()].filter((e) => (deleted[e.id] ?? 0) < e.updatedAt);
  return { state: { ...current, entries, deleted }, added, updated, removed: byId.size - entries.length };
}

/** Reads a backup file. Throws with a plain message if it is not one. */
export function readBackup(text, today = isoLocal()) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not a backup from this tracker.'); }
  if (data?.app !== 'ngo-impact-tracker' || !Array.isArray(data.entries)) throw new Error('This file is not a backup from this tracker.');
  const entries = [];
  let skipped = 0;
  for (const raw of data.entries) {
    const r = checkEntry(raw ?? {}, today);
    if (r.value) entries.push(r.value); else skipped += 1;
  }
  const deleted = {};
  for (const [id, at] of Object.entries(data.deleted ?? {})) if (Number(at)) deleted[id] = Number(at);
  return { org: String(data.org ?? '').slice(0, 80), entries, deleted, skipped };
}

const COLUMNS = ['date', 'programme', 'place', 'people', 'method', 'volunteers', 'hours', 'spend', 'notes', 'id'];
const HEADINGS = {
  date: 'Date', programme: 'Programme', place: 'Place', people: 'People reached', method: 'How counted',
  volunteers: 'Volunteers', hours: 'Hours each', spend: 'Money spent', notes: 'Notes', id: 'ID',
};
const ALIASES = {
  date: ['date', 'activitydate', 'eventdate', 'day'],
  programme: ['programme', 'program', 'project', 'activity', 'event', 'campaign'],
  place: ['place', 'location', 'venue', 'city', 'village', 'school', 'district'],
  people: ['peoplereached', 'people', 'participants', 'beneficiaries', 'attendees', 'attendance', 'reached', 'children', 'students'],
  method: ['howcounted', 'method', 'countmethod', 'evidence'],
  volunteers: ['volunteers', 'noofvolunteers', 'volunteercount'],
  hours: ['hourseach', 'hours', 'hourspervolunteer', 'duration'],
  spend: ['moneyspent', 'spend', 'spent', 'cost', 'amount', 'expense', 'expenses', 'expenditure'],
  notes: ['notes', 'note', 'remarks', 'comments', 'description'],
  id: ['id'],
};

export function toCSV(entries) {
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stops spreadsheets running text as a formula
    return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const rows = entries.map((e) => COLUMNS.map((c) => cell(c === 'method' ? METHODS[e.method] : e[c])).join(','));
  return [COLUMNS.map((c) => HEADINGS[c]).join(','), ...rows].join('\r\n') + '\r\n';
}

export function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i += 1; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/** Turns a spreadsheet into activities. Bad rows are reported by line, never guessed. */
export function fromCSV(text, today = isoLocal()) {
  const [head, ...rows] = parseCSV(text);
  if (!head) throw new Error('This file is empty.');
  const plain = head.map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
  const at = {};
  for (const [field, names] of Object.entries(ALIASES)) {
    for (const n of names) {
      const i = plain.indexOf(n);
      if (i >= 0 && !Object.values(at).includes(i)) { at[field] = i; break; }
    }
  }
  const missing = ['date', 'programme', 'place', 'people'].filter((f) => !(f in at));
  if (missing.length) throw new Error(`Could not find a column for: ${missing.map((f) => HEADINGS[f].toLowerCase()).join(', ')}.`);
  const entries = [], problems = [];
  rows.forEach((r, i) => {
    const raw = {};
    for (const [f, col] of Object.entries(at)) raw[f] = (r[col] ?? '').trim().replace(/^'(?=[=+\-@])/, '');
    const res = checkEntry(raw, today);
    if (res.value) entries.push(res.value);
    else problems.push({ row: i + 2, message: Object.values(res.errors).join(' ') });
  });
  return { entries, problems };
}
