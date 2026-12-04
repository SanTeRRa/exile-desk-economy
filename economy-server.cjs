'use strict';

const http = require('node:http');
const { groups, overviewPath, normalize } = require('./economy-contract.cjs');

function createEconomyServer({ fetchUpstream = fetch, userAgent, now = Date.now, cache = new Map() } = {}) {
  if (!userAgent) throw new Error('Set EXILE_DESK_ECONOMY_USER_AGENT with application name and contact');
  const pending = new Map();
  let blockedUntil = 0;
  const fail = (status, message) => Object.assign(new Error(message), { status });
  async function get(path) {
    const saved = cache.get(path);
    if (saved && saved.until > now()) return saved;
    if (blockedUntil > now()) throw fail(429, 'poe.ninja rate limit');
    if (pending.has(path)) return pending.get(path);
    const request = (async () => {
      const headers = { 'User-Agent': userAgent };
      if (saved?.etag) headers['If-None-Match'] = saved.etag;
      const response = await fetchUpstream('https://poe.ninja/poe2/api/economy/' + path,
        { headers, redirect: 'error', signal: AbortSignal.timeout(10000) });
      if (response.status === 429) {
        const retry = response.headers.get('retry-after');
        const seconds = retry && /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - now();
        blockedUntil = now() + (seconds > 0 ? seconds : 60000);
        throw fail(429, 'poe.ninja rate limit');
      }
      if (!response.ok && response.status !== 304) throw fail(502, 'poe.ninja unavailable');
      const notModified = response.status === 304 && saved;
      const control = response.headers.get('cache-control') ?? (notModified ? saved.control : '');
      const maxAge = Number(/(?:^|,)\s*max-age=(\d+)/i.exec(control)?.[1] || 0);
      const age = Number(response.headers.get('age') || 0);
      const timestamp = Date.parse(response.headers.get('last-modified') || response.headers.get('date'));
      const entry = {
        body: notModified ? saved.body : await response.json(),
        updated: notModified ? saved.updated : Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null,
        etag: response.headers.get('etag') ?? (notModified ? saved.etag : null),
        control,
        until: /\bno-cache\b/i.test(control) ? 0 : now() + Math.max(0, maxAge - age) * 1000
      };
      if (/\b(?:no-store|private)\b/i.test(control)) cache.delete(path);
      else cache.set(path, entry);
      return entry;
    })();
    pending.set(path, request);
    try { return await request; } finally { pending.delete(path); }
  }
  return http.createServer(async (req, res) => {
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store',
        ...(status === 429 ? { 'Retry-After': Math.max(1, Math.ceil((blockedUntil - now()) / 1000)) } : {}) });
      res.end(JSON.stringify(data));
    };
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method !== 'GET' || !['/leagues', '/economy'].includes(url.pathname)) return send(404, { error: 'Not found' });
      const { body: leagues } = await get('leagues');
      if (!Array.isArray(leagues) || !leagues[0]?.id) throw fail(502, 'No active economy league');
      if (url.pathname === '/leagues') return send(200, leagues);
      const league = url.searchParams.get('league') || leagues[0].id;
      if (!leagues.some(entry => entry.id === league)) return send(400, { error: 'Unknown economy league' });
      const feeds = {};
      for (const [cat, type] of Object.entries(groups)) {
        const params = new URLSearchParams({ league, type });
        feeds[cat] = await get(overviewPath(cat) + '?' + params);
      }
      send(200, normalize(league, feeds));
    } catch (error) {
      send(error.status || 502, { error: error.status ? error.message : 'Economy upstream unavailable' });
    }
  });
}

if (require.main === module) {
  createEconomyServer({ userAgent: process.env.EXILE_DESK_ECONOMY_USER_AGENT })
    .listen(Number(process.env.PORT || 8787), process.env.EXILE_DESK_ECONOMY_BIND || '127.0.0.1');
}
module.exports = { createEconomyServer };

