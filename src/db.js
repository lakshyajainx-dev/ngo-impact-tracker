// One small wrapper, two databases: hosted Postgres when DATABASE_URL is set, otherwise a local one in a folder.
import { readdirSync, readFileSync } from 'node:fs';

const wrap = (query) => ({
  q: async (sql, args = []) => (await query(sql, args)).rows,
  one: async (sql, args = []) => (await query(sql, args)).rows[0] ?? null,
});

export async function openDb(url = process.env.DATABASE_URL, dir = './.localdb') {
  if (url) {
    const { default: pg } = await import('pg');
    pg.types.setTypeParser(1082, (s) => s);            // dates stay as 2026-04-09
    pg.types.setTypeParser(1700, Number); pg.types.setTypeParser(20, Number);
    const pool = new pg.Pool({ connectionString: url.replace(/sslmode=(require|prefer|verify-ca)/, 'sslmode=verify-full'), max: 5, idleTimeoutMillis: 10_000 });
    pool.on('error', (e) => console.error('db idle', e.message));
    return { ...wrap((s, a) => pool.query(s, a)), script: (s) => pool.query(s), close: () => pool.end(),
      async tx(fn) {
        const cl = await pool.connect();
        try { await cl.query('begin'); const r = await fn(wrap((s, a) => cl.query(s, a))); await cl.query('commit'); return r; }
        catch (e) { await cl.query('rollback').catch(() => {}); throw e; } finally { cl.release(); }
      } };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const parsers = { 1082: (s) => s, 1700: Number, 20: Number };
  const lite = await PGlite.create(dir ?? undefined, { parsers });
  return { ...wrap((s, a) => lite.query(s, a)), script: (s) => lite.exec(s), close: () => lite.close(),
    tx: (fn) => lite.transaction((t) => fn(wrap((s, a) => t.query(s, a)))) };
}

/** Runs each migrations/*.sql file once, in order. */
export async function migrate(db, folder = new URL('../migrations/', import.meta.url)) {
  await db.script('create table if not exists migrations(name text primary key, at timestamptz not null default now())');
  const done = new Set((await db.q('select name from migrations')).map((r) => r.name));
  for (const f of readdirSync(folder).filter((n) => n.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    await db.script(`begin; ${readFileSync(new URL(f, folder), 'utf8')}; insert into migrations(name) values('${f}'); commit;`);
    console.log(`Database: ${f}`);
  }
}
