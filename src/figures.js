// The rules behind every number. Pure functions, covered by test/figures.test.js.
import { addDays, today } from './core.js';

export const METHODS = { register: 'Register of names', signin: 'Sign-in sheet', headcount: 'Headcount', estimate: 'Estimate' };
export const UNITS = { children: 'children', people: 'people', animals: 'animals', items: 'items' };
export const PERIODS = { fy: 'This financial year', lastfy: 'Last financial year', '12m': 'Last 12 months', all: 'All time' };
export const LEVELS = {
  reading: ['Beginner', 'Letters', 'Words', 'Paragraph', 'Story'],
  maths: ['Beginner', 'Numbers 1 to 9', 'Numbers 10 to 99', 'Subtraction', 'Division'],
};
const isPeople = (u) => u === 'people' || u === 'children';
const sum = (xs, f) => xs.reduce((t, x) => t + f(x), 0);

/** Indian financial year, April to March. Nulls mean no limit. */
export function range(period, now = today()) {
  const [y, m] = now.split('-').map(Number), fy = m >= 4 ? y : y - 1;
  if (period === 'fy') return [`${fy}-04-01`, now];
  if (period === 'lastfy') return [`${fy - 1}-04-01`, `${fy}-03-31`];
  if (period === '12m') return [addDays(`${y - 1}${now.slice(4)}`.replace('-02-29', '-02-28'), 1), now];
  return [null, null];
}
export const yearGone = (now = today()) => { const [s] = range('fy', now); return Math.min(1, (Date.parse(now) - Date.parse(s)) / 864e5 / 365); };

const group = (xs, key) => {
  const m = new Map();
  for (const x of xs) { const g = m.get(key(x)) ?? { name: key(x), unit: x.unit, reached: 0, count: 0, spend: 0 }; g.reached += x.reached; g.count += 1; g.spend += x.spend; m.set(g.name, g); }
  return [...m.values()].map((g) => ({ ...g, each: g.reached ? g.spend / g.reached : null })).sort((a, b) => b.reached - a.reached);
};

/** People are only ever added to people. Animals and items get their own totals. */
export function summarise(acts) {
  const ppl = acts.filter((a) => isPeople(a.unit)), reached = sum(ppl, (a) => a.reached), months = new Map();
  if (ppl.length) {
    const ks = ppl.map((a) => a.date.slice(0, 7)).sort(), last = ks.at(-1); let [y, m] = ks[0].split('-').map(Number);
    for (let k = ks[0]; k <= last;) { months.set(k, 0); m += 1; if (m > 12) { m = 1; y += 1; } k = `${y}-${String(m).padStart(2, '0')}`; }
    for (const a of ppl) months.set(a.date.slice(0, 7), months.get(a.date.slice(0, 7)) + a.reached);
  }
  const share = (f) => reached ? sum(ppl.filter(f), (a) => a.reached) / reached : 0;
  return {
    reached, count: acts.length, spend: sum(acts, (a) => a.spend), hours: sum(acts, (a) => a.volunteers * a.hours),
    others: ['animals', 'items'].map((u) => ({ unit: u, reached: sum(acts.filter((a) => a.unit === u), (a) => a.reached) })).filter((o) => o.reached),
    programmes: group(acts, (a) => a.programme), places: group(ppl, (a) => a.place), months: [...months].map(([month, n]) => ({ month, n })),
    methods: Object.keys(METHODS).map((m) => ({ method: m, share: share((a) => a.method === m) })),
    checked: share((a) => a.status === 'checked'), named: share((a) => a.method === 'register' || a.method === 'signin'),
  };
}

/** First test against latest test, per child. A child tested once proves nothing, so they are counted separately. */
export function progress(levels) {
  return Object.fromEntries(Object.keys(LEVELS).map((s) => {
    const by = new Map();
    for (const l of levels.filter((x) => x.subject === s).sort((a, b) => a.date < b.date ? -1 : 1)) by.set(l.learner_id, [...(by.get(l.learner_id) ?? []), l.level]);
    const pairs = [...by.values()].filter((v) => v.length > 1).map((v) => [v[0], v.at(-1)]);
    const at = (i) => LEVELS[s].map((_, lv) => pairs.filter((p) => p[i] === lv).length);
    return [s, { tested: by.size, twice: pairs.length, up: pairs.filter(([a, b]) => b > a).length, down: pairs.filter(([a, b]) => b < a).length, first: at(0), latest: at(1) }];
  }));
}
