// A tiny pretend browser: keeps cookies, sends forms the way a page does.
export function browser(port) {
  const base = `http://localhost:${port}`, jar = new Map();
  const call = async (method, path, body, headers = {}) => {
    const r = await fetch(base + path, { method, redirect: 'manual', headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...(method === 'POST' ? { origin: base, 'content-type': 'application/x-www-form-urlencoded' } : {}), ...headers }, body: method === 'POST' ? new URLSearchParams(body ?? []).toString() : undefined });
    for (const c of r.headers.getSetCookie()) { const [kv, ...rest] = c.split('; '), i = kv.indexOf('='); if (rest.includes('Max-Age=0')) jar.delete(kv.slice(0, i)); else jar.set(kv.slice(0, i), kv.slice(i + 1)); }
    return { status: r.status, to: r.headers.get('location'), text: await r.text(), headers: r.headers };
  };
  return { jar, get: (p, h) => call('GET', p, null, h), post: (p, b, h) => call('POST', p, b, h) };
}
