// Makes Vercel's build output: static files plus one function. Runs database updates on production builds.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { openDb, migrate } from '../src/db.js';
import { HEADERS } from '../src/headers.js';

const out = '.vercel/output', fn = `${out}/functions/app.func`;
rmSync(out, { recursive: true, force: true });
mkdirSync(fn, { recursive: true });
cpSync('public', `${out}/static`, { recursive: true });
for (const d of ['src', 'migrations', 'node_modules', 'package.json']) cpSync(d, `${fn}/${d}`, { recursive: true, filter: (p) => !/@electric-sql|node_modules\/\.|\.woff2?$/.test(p) });
writeFileSync(`${fn}/.vc-config.json`, JSON.stringify({ runtime: 'nodejs24.x', handler: 'src/vercel.js', launcherType: 'Nodejs', shouldAddHelpers: false, regions: ['sin1'], maxDuration: 30 }));
writeFileSync(`${out}/config.json`, JSON.stringify({ version: 3, routes: [
  { src: '/(.*)', headers: HEADERS, continue: true },
  { src: '/fonts/(.*)', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' }, continue: true },
  { handle: 'filesystem' },
  { src: '/(.*)', dest: '/app' },
] }));
if (process.env.VERCEL_ENV === 'production') {
  const db = await openDb(process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL);
  await migrate(db); await db.close();
}
console.log('Build ready');
