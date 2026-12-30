// Made-up organisation for trying the app. Deleted after 24 hours.
import { randomUUID } from 'node:crypto';
import { addDays, hashPassword, sha, today, token } from './core.js';

export const clearSamples = (db) => db.q(`delete from orgs where demo and created_at < now() - interval '24 hours'`);

export async function makeSample(db) {
  await clearSamples(db);
  return db.tx(async (t) => {
    const id = async (sql, a) => (await t.one(`${sql} returning id`, a)).id, now = today();
    const org = await id(`insert into orgs(name,about,contact,slug,demo) values('Sample Foundation','Made-up organisation for trying the tracker.','hello@example.org',$1,true)`, [`sample-${token(6).toLowerCase()}`]);
    const pass = await hashPassword(token());
    const user = (name, role) => id('insert into users(org_id,name,login,pass,role) values($1,$2,$3,$4,$5)', [org, name, `${token(9)}@sample.invalid`.toLowerCase(), pass, role]);
    const me = await user('You (sample admin)', 'admin'), vol = await user('Ritu (sample volunteer)', 'volunteer');
    const prog = (n, k, u, g) => id('insert into programmes(org_id,name,kind,unit,goal) values($1,$2,$3,$4,$5)', [org, n, k, u, g]);
    const classes = await prog('Evening classes', 'teaching', 'children', 1200), meals = await prog('Meal and clothing drive', 'outreach', 'people', 1500), animals = await prog('Stray animal feeding', 'outreach', 'animals', 600);
    const place = (n) => id('insert into places(org_id,name) values($1,$2)', [org, n]);
    const ward = await place('Ward 4 school'), hall = await place('Station Road hall');
    const fund = (n, r) => id('insert into funders(org_id,name,received) values($1,$2,$3)', [org, n, r]);
    const f1 = await fund('Example Trust', 60000), f2 = await fund('Individual donors', 45000);
    const kids = [];
    for (const [i, n] of ['Aarav', 'Diya', 'Farhan', 'Gauri', 'Ishan', 'Joya', 'Kabir', 'Lata', 'Mohit', 'Nisha', 'Omkar', 'Pari'].entries())
      kids.push(await id('insert into learners(org_id,code,name,grp,birth_year,joined,consent_on,consent_how) values($1,$2,$3,$4,$5,$6,$6,$7)', [org, `L-${String(i + 1).padStart(3, '0')}`, n, i < 7 ? 'Group A' : 'Group B', 2015 + (i % 5), addDays(now, -200), 'Signed form']));
    const act = async (ago, p, pl, f, reached, method, vols, hrs, spend, notes, status, who = vol) => {
      const a = randomUUID();
      await t.q(`insert into activities(id,org_id,date,programme_id,place_id,funder_id,reached,method,volunteers,hours,spend,notes,status,created_by,checked_by,checked_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [a, org, addDays(now, -ago), p, pl, f, reached, method, vols, hrs, spend, notes, status, who, status === 'checked' ? me : null, status === 'checked' ? new Date() : null]);
      return a;
    };
    for (let w = 0; w < 26; w += 1) {
      const here = kids.filter((_, i) => (i * 7 + w * 5) % 11 > 2 && !(i === 4 && w < 6) && !(i === 9 && w < 5));
      const a = await act(w * 7 + 2, classes, ward, f1, here.length, 'register', 3, 2, 900, ['Reading in pairs.', 'Number games.', 'Story time and spelling.'][w % 3], w < 2 ? 'waiting' : 'checked');
      for (const k of here) await t.q('insert into attendance values($1,$2)', [a, k]);
    }
    for (const [i, n] of [180, 140, 210, 95, 160, 120].entries()) await act(i * 29 + 6, meals, hall, i % 2 ? f1 : f2, n, i % 3 ? 'headcount' : 'estimate', 8, 4, 7000 + i * 900, 'Hot meals and warm clothes.', i ? 'checked' : 'waiting');
    for (let i = 0; i < 5; i += 1) await act(i * 24 + 4, animals, hall, f2, 40 + i * 9, 'headcount', 4, 2, 1500, 'Evening feeding round.', 'checked');
    for (const [i, k] of kids.entries()) for (const [s, o] of [['reading', 0], ['maths', 1]]) {
      const start = (i + o) % 3;
      await t.q('insert into levels(learner_id,subject,level,date,by_user) values($1,$2,$3,$4,$5)', [k, s, start, addDays(now, -190), me]);
      if (i !== 9) await t.q('insert into levels(learner_id,subject,level,date,by_user) values($1,$2,$3,$4,$5)', [k, s, Math.min(4, start + (i % 4 === 0 ? 0 : i % 3 === 0 ? 2 : 1)), addDays(now, -12), me]);
    }
    await t.q('insert into audit(org_id,who,what) values($1,$2,$3)', [org, 'System', 'Sample organisation created']);
    return me;
  });
}
