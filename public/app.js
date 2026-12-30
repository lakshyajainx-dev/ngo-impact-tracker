import {
  METHODS, PERIODS, checkEntry, fromCSV, isoLocal, merge, periodRange, pick, readBackup, summarise, toCSV,
} from './logic.js';
import { sample } from './sample.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n) => Math.round(n).toLocaleString('en-IN');
const rupees = (n) => `₹${n > 0 && n < 10 ? n.toLocaleString('en-IN', { maximumFractionDigits: 1 }) : num(n)}`;
const each = (n) => (n === null ? 'No people logged' : rupees(n));
const day = (iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => {
  const [y, m, d = 1] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', opts);
};
const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;

// ---- Saved state -------------------------------------------------------------------------
const KEY = 'ngo-impact-tracker.v1';
let state;
let canSave = true;

function load() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) {
      const s = JSON.parse(saved);
      return { org: '', deleted: {}, isSample: false, lastBackup: null, ...s, entries: s.entries };
    }
  } catch { canSave = false; }
  return { org: '', entries: sample(), deleted: {}, isSample: true, lastBackup: null };
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); canSave = true; } catch { canSave = false; }
  if (!canSave) toast('This browser would not save. Download a backup now, before you close the page.');
}
const startOwn = () => { if (state.isSample) { state.entries = []; state.deleted = {}; state.isSample = false; } };

// ---- Small pieces ------------------------------------------------------------------------
let toastTimer;
function toast(text, undo) {
  const [label, button] = $('toast').children;
  label.textContent = text;
  button.hidden = !undo;
  button.onclick = () => { $('toast').hidden = true; undo(); };
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, undo ? 10000 : 5000);
}
function ask(head, text, yes, then) {
  $('askhead').textContent = head;
  $('asktext').textContent = text;
  $('yes').textContent = yes;
  $('yes').onclick = () => { $('ask').close(); then(); };
  $('no').onclick = () => $('ask').close();
  $('ask').showModal();
}
function download(name, type, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// Widths and heights are set from script because the page's security policy blocks inline styles.
const size = (root) => root.querySelectorAll('[data-size]').forEach((el) => {
  el.style[el.dataset.axis === 'y' ? 'height' : 'width'] = `${el.dataset.size}%`;
});

// ---- Dashboard ---------------------------------------------------------------------------
const view = { period: '12m', programme: '', q: '', limit: 30 };
const names = (key) => [...new Set(state.entries.map((e) => e[key]))].sort((a, b) => a.localeCompare(b));

function bars(groups) {
  const top = groups[0]?.people || 1;
  return groups.slice(0, 10).map((g) => `<div class="row">
    <p><b>${esc(g.name)}</b><span>${num(g.people)}</span></p>
    <div class="track"><i data-size="${(g.people / top) * 100}"></i></div>
    <small>${plural(g.activities, 'activity', 'activities')}, ${rupees(g.spend)} spent${g.perPerson === null ? '' : `, ${rupees(g.perPerson)} a person`}</small>
  </div>`).join('') + (groups.length > 10 ? `<p><small>And ${groups.length - 10} more. The donor report lists them all.</small></p>` : '');
}

function drawDashboard() {
  if (!names('programme').includes(view.programme)) view.programme = '';
  $('prog').innerHTML = `<option value="">All programmes</option>${names('programme').map((p) => `<option>${esc(p)}</option>`).join('')}`;
  $('prog').value = view.programme;
  $('period').value = view.period;

  const s = summarise(pick(state.entries, { period: view.period, programme: view.programme }));
  const none = s.activities === 0;
  $('dash').hidden = none;
  $('empty').hidden = !none;
  $('chart').hidden = none;
  $('finding2').hidden = none;
  if (none) {
    const never = state.entries.length === 0;
    $('finding').textContent = never ? 'Your impact starts with one activity' : 'Nothing logged for this choice';
    $('emptyhead').textContent = never ? 'Log the last thing you did' : 'Try a longer period or another programme';
    $('emptytext').textContent = never
      ? 'A date, a place and how many people came is enough. The dashboard and donor report fill in from there.'
      : 'Your other activities are still saved.';
    return;
  }

  const what = view.programme || plural(s.programmes.length, 'programme', 'programmes');
  $('finding').textContent = `${plural(s.people, 'person', 'people')} reached through ${what}`;
  const best = s.months.reduce((a, b) => (b.people > a.people ? b : a));
  $('finding2').textContent = `${day(best.month, { month: 'long', year: 'numeric' })} was the biggest month, with ${num(best.people)}. Someone who came twice is counted twice.`;

  const months = s.months.slice(-60);
  const dense = months.length > 14;
  const step = Math.ceil(months.length / 5);
  $('chart').classList.toggle('dense', dense);
  $('chart').setAttribute('aria-label', `People reached by month. ${months.slice(-24).map((m) => `${day(m.month, { month: 'short', year: 'numeric' })}: ${m.people}`).join(', ')}`);
  $('chart').innerHTML = months.map((m, i) => `<div class="${m.people ? '' : 'zero'}${i % step === 0 ? ' tick' : ''}">
    <b>${m.people ? num(m.people) : ''}</b><i data-axis="y" data-size="${(m.people / (best.people || 1)) * 72}"></i>
    <span>${day(m.month, { month: 'short' })}\n${i === 0 || m.month.endsWith('-01') || dense ? m.month.slice(0, 4) : ''}</span></div>`).join('');
  size($('chart'));

  $('figures').innerHTML = [
    ['Activities', num(s.activities)],
    ['Money spent', rupees(s.spend)],
    ['Cost per person', each(s.perPerson)],
    ['Volunteer hours', num(s.volunteerHours)],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $('progs').innerHTML = bars(s.programmes);
  $('places').innerHTML = bars(s.places);
  size($('dash'));

  const signed = s.methods.find((m) => m.method === 'signin').share;
  $('trusthead').textContent = `${Math.round(signed * 100)}% of this count is backed by sign-in sheets`;
  $('methods').innerHTML = `<div class="split">${s.methods.map((m) => `<i class="m-${m.method}" data-size="${m.share * 100}"></i>`).join('')}</div>
    <ul>${s.methods.map((m) => `<li><i class="m-${m.method}"></i>${METHODS[m.method]}: ${num(m.people)}</li>`).join('')}</ul>`;
  size($('methods'));
}

// ---- Activities --------------------------------------------------------------------------
let editing = null;

function drawList() {
  const found = pick(state.entries, { q: view.q });
  $('count').textContent = view.q ? `${plural(found.length, 'match', 'matches')} for “${view.q}”` : plural(found.length, 'activity', 'activities');
  $('list').innerHTML = found.slice(0, view.limit).map((e) => `<li>
    <div class="n">${num(e.people)}<small>${esc(METHODS[e.method]).toLowerCase()}</small></div>
    <div><h3>${esc(e.programme)}</h3><p>${day(e.date)}, ${esc(e.place)}. ${rupees(e.spend)} spent.${e.notes ? ` ${esc(e.notes)}` : ''}</p></div>
    <div class="act"><button type="button" data-edit="${esc(e.id)}" aria-label="Edit ${esc(e.programme)}, ${day(e.date)}">Edit</button><button type="button" data-del="${esc(e.id)}" aria-label="Delete ${esc(e.programme)}, ${day(e.date)}">Delete</button></div>
  </li>`).join('');
  $('more').hidden = found.length <= view.limit;
  const options = (key) => names(key).map((n) => `<option value="${esc(n)}"></option>`).join('');
  $('l-prog').innerHTML = options('programme');
  $('l-place').innerHTML = options('place');
}

function showErrors(errors) {
  for (const old of $('form').querySelectorAll('.err')) old.remove();
  for (const el of $('form').elements) { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); }
  let first;
  for (const [field, message] of Object.entries(errors)) {
    const el = $(`f-${field}`);
    const note = document.createElement('span');
    note.className = 'err';
    note.id = `e-${field}`;
    note.textContent = message;
    el.after(note);
    el.setAttribute('aria-invalid', 'true');
    el.setAttribute('aria-describedby', note.id);
    first ??= el;
  }
  first?.focus();
}
function resetForm(keep = {}) {
  editing = null;
  $('form').reset();
  $('f-date').value = keep.date ?? isoLocal();
  $('f-date').max = isoLocal();
  if (keep.place) $('f-place').value = keep.place;
  $('formhead').textContent = 'Log an activity';
  $('save').textContent = 'Save activity';
  $('cancel').hidden = true;
  showErrors({});
}
$('form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const raw = Object.fromEntries(new FormData($('form')));
  const { value, errors } = checkEntry({ ...raw, id: editing, updatedAt: Date.now() });
  if (errors) return showErrors(errors);
  startOwn();
  state.entries = [...state.entries.filter((e) => e.id !== value.id), value];
  const was = editing;
  resetForm({ date: value.date, place: value.place });
  save();
  draw();
  if (canSave) toast(was ? 'Changes saved.' : `Saved. ${plural(value.people, 'person', 'people')} added.`);
  $('f-programme').focus();
});
$('cancel').onclick = () => resetForm();
$('list').addEventListener('click', (ev) => {
  const { edit, del } = ev.target.dataset;
  const e = state.entries.find((x) => x.id === (edit ?? del));
  if (!e) return;
  if (edit) {
    showErrors({});
    editing = e.id;
    for (const k of ['date', 'programme', 'place', 'people', 'method', 'volunteers', 'hours', 'spend', 'notes']) $(`f-${k}`).value = e[k];
    $('formhead').textContent = 'Edit activity';
    $('save').textContent = 'Save changes';
    $('cancel').hidden = false;
    $('form').scrollIntoView({ block: 'nearest' });
    $('f-date').focus();
  } else {
    if (editing === e.id) resetForm();
    state.entries = state.entries.filter((x) => x.id !== e.id);
    state.deleted[e.id] = Date.now();
    save();
    draw();
    toast('Activity deleted.', () => {
      delete state.deleted[e.id];
      state.entries.push({ ...e, updatedAt: Date.now() });
      save();
      draw();
    });
  }
});
$('q').oninput = () => { view.q = $('q').value.trim(); view.limit = 30; drawList(); };
$('more').onclick = () => { view.limit += 60; drawList(); };

// ---- Donor report ------------------------------------------------------------------------
let rperiod = '12m';
function reportData() {
  const entries = pick(state.entries, { period: rperiod });
  const dates = entries.map((e) => e.date).sort();
  let [from, to] = periodRange(rperiod);
  from ??= dates[0]; to ??= dates.at(-1);
  return { s: summarise(entries), range: from ? `${day(from)} to ${day(to)}` : '', org: state.org || (state.isSample ? 'Sample organisation' : 'Our organisation') };
}
const counted = (s) => s.methods.filter((m) => m.people).map((m) => `${Math.round(m.share * 100)}% ${METHODS[m.method].toLowerCase()}`).join(', ');

function drawReport() {
  $('rperiod').value = rperiod;
  const { s, range, org } = reportData();
  $('print').disabled = $('copy').disabled = !s.activities;
  if (!s.activities) { $('paper').innerHTML = '<h1>Nothing to report yet</h1><p class="sub">Choose a longer period, or log an activity first.</p>'; return; }
  const table = (title, first, groups) => `<h2>${title}</h2><table><thead><tr><th>${first}</th><th>People</th><th>Spent</th><th>Per person</th></tr></thead><tbody>${
    groups.map((g) => `<tr><td>${esc(g.name)}</td><td>${num(g.people)}</td><td>${rupees(g.spend)}</td><td>${g.perPerson === null ? 'n/a' : rupees(g.perPerson)}</td></tr>`).join('')}</tbody></table>`;
  $('paper').innerHTML = `<h1>${esc(org)}: impact report</h1><p class="sub">${range}${state.isSample ? '. Made-up sample data.' : ''}</p>
    <dl class="nums">${[['People reached', num(s.people)], ['Activities', num(s.activities)], ['Money spent', rupees(s.spend)], ['Volunteer hours', num(s.volunteerHours)]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${table('Programmes', 'Programme', s.programmes)}${table('Places', 'Place', s.places)}
    <h2>How people were counted</h2><p>By ${counted(s)}. People reached is the total attendance across activities, so a person who came to two activities is counted twice.</p>
    <p class="foot">Prepared on ${day(isoLocal())} from the organisation's own activity log. Figures have not been audited.</p>`;
}
$('rperiod').onchange = () => { rperiod = $('rperiod').value; drawReport(); };
$('print').onclick = () => window.print();
$('copy').onclick = async () => {
  const { s, range, org } = reportData();
  const text = [
    `${org}: impact report${state.isSample ? ' (made-up sample data)' : ''}`, range, '',
    `People reached: ${num(s.people)} (attendance; repeat visitors counted each time)`,
    `Activities: ${num(s.activities)}`, `Money spent: ${rupees(s.spend)}`, `Volunteer hours: ${num(s.volunteerHours)}`, '',
    ...s.programmes.map((g) => `${g.name}: ${plural(g.people, 'person', 'people')}, ${rupees(g.spend)}`), '',
    `Counted by ${counted(s)}. Not audited.`,
  ].join('\n');
  try { await navigator.clipboard.writeText(text); toast('Report copied.'); } catch { toast('This browser blocked copying. Use print instead.'); }
};

// ---- Your data ---------------------------------------------------------------------------
function drawData() {
  if (document.activeElement !== $('orgname')) $('orgname').value = state.org;
  $('lastbackup').textContent = state.lastBackup ? `Last backup from this browser: ${day(state.lastBackup)}.` : 'You have not downloaded a backup from this browser yet.';
}
$('orgname').onchange = () => { state.org = $('orgname').value.trim(); save(); draw(); };
$('backup').onclick = () => {
  const { org, entries, deleted } = state;
  download(`impact-backup-${isoLocal()}.json`, 'application/json', JSON.stringify({ app: 'ngo-impact-tracker', version: 1, org, entries, deleted }, null, 1));
  state.lastBackup = isoLocal();
  save();
  drawData();
};
$('csv').onclick = () => download(`impact-activities-${isoLocal()}.csv`, 'text/csv', `\uFEFF${toCSV(pick(state.entries))}`);
$('file').onchange = async () => {
  const file = $('file').files[0];
  if (!file) return;
  const box = $('result');
  try {
    if (file.size > 5e6) throw new Error('This file is over 5 MB, which is too large for this tracker.');
    const text = await file.text();
    let incoming, problems = [];
    if (/^\s*\{/.test(text)) {
      incoming = readBackup(text);
      if (incoming.skipped) problems.push(`${plural(incoming.skipped, 'activity was', 'activities were')} left out because details were missing or wrong.`);
    } else {
      const r = fromCSV(text);
      incoming = { entries: r.entries, deleted: {} };
      problems = r.problems.map((p) => `Row ${p.row}: ${p.message}`);
    }
    if (incoming.entries.length) startOwn();
    const r = merge(state, incoming);
    state = r.state;
    if (!state.org && incoming.org) state.org = incoming.org;
    save();
    draw();
    box.innerHTML = `<p><b>${plural(r.added, 'activity', 'activities')} added, ${num(r.updated)} updated${r.removed ? `, ${num(r.removed)} removed` : ''}.</b></p>${
      problems.length ? `<p class="bad">Fix these in the file and bring it in again:</p><ul>${problems.slice(0, 20).map((p) => `<li>${esc(p)}</li>`).join('')}${problems.length > 20 ? `<li>And ${problems.length - 20} more.</li>` : ''}</ul>` : ''}`;
  } catch (err) {
    box.innerHTML = `<p class="bad">${esc(err.message)}</p>`;
  }
  $('file').value = '';
};
$('wipe').onclick = () => ask('Delete everything in this browser?', `${plural(state.entries.length, 'activity', 'activities')} will be removed. This cannot be undone unless you have a backup.`, 'Delete everything', () => {
  state = { org: '', entries: [], deleted: {}, isSample: false, lastBackup: null };
  save();
  resetForm();
  draw();
  toast('Everything here has been deleted.');
});
$('start').onclick = () => { startOwn(); save(); draw(); location.hash = '#activities'; };

// ---- Views -------------------------------------------------------------------------------
const VIEWS = { dashboard: drawDashboard, activities: drawList, report: drawReport, data: drawData };
const here = () => (location.hash.slice(1) in VIEWS ? location.hash.slice(1) : 'dashboard');
function draw() {
  const now = here();
  $('org').textContent = state.org || 'NGO impact tracker';
  $('samplebar').hidden = !state.isSample;
  for (const v of Object.keys(VIEWS)) $(`v-${v}`).hidden = v !== now;
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === `#${now}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  VIEWS[now]();
}

const periodOptions = Object.entries(PERIODS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('period').innerHTML = $('rperiod').innerHTML = periodOptions;
$('f-method').innerHTML = Object.entries(METHODS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
$('period').onchange = () => { view.period = $('period').value; drawDashboard(); };
$('prog').onchange = () => { view.programme = $('prog').value; drawDashboard(); };
addEventListener('hashchange', () => { draw(); scrollTo(0, 0); });
addEventListener('storage', (ev) => { if (ev.key === KEY) { state = load(); draw(); } }); // another tab saved

state = load();
resetForm();
draw();
