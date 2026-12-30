import { openDb } from './db.js';
import { makeApp } from './app.js';

const ready = openDb().then(makeApp);
export default async (req, res) => (await ready).handle(req, res);
