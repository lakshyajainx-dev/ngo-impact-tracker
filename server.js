// Local copy of the live site: same pages, same headers, a database in a folder.
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { openDb, migrate } from './src/db.js';
import { makeApp } from './src/app.js';
import { HEADERS } from './src/headers.js';

process.chdir(import.meta.dirname);
const TYPES = { '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.html': 'text/html; charset=utf-8', '.txt': 'text/plain' };
export async function start(port, dir) {
  const db = await openDb(undefined, dir);
  await migrate(db);
  const app = makeApp(db);
  const server = createServer((req, res) => {
    for (const [k, v] of Object.entries(HEADERS)) if (!k.startsWith('Strict')) res.setHeader(k, v);
    let f = join('public', normalize(decodeURIComponent(req.url.split('?')[0])));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (f.startsWith('public') && existsSync(f)) { res.writeHead(200, { 'Content-Type': TYPES[extname(f)] ?? 'application/octet-stream' }); return createReadStream(f).pipe(res); }
    app.handle(req, res);
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { db, server, port: server.address().port };
}
if (import.meta.main) { const s = await start(Number(process.env.PORT ?? 4310)); console.log(`http://localhost:${s.port}`); }
