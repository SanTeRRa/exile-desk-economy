'use strict';

const fs = require('node:fs/promises');
const { once } = require('node:events');
const { createEconomyServer } = require('./economy-server.cjs');

const PAGES = 'https://santerra.github.io/exile-desk-economy/';
const MAX_LEAGUES = 6;
// Uniques are optional: poe.ninja has none for Standard between leagues, which used to block publishing.
const complete = data => data && data.league && Array.isArray(data.items) &&
  data.items.some(item => item.cat === 'currency');
const slug = id => id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
// Current challenge (mechanic) league: first softcore league that is not Standard/Hardcore.
// When a new league appears on poe.ninja it becomes the default automatically.
const permanent = id => /^(standard|hardcore)$/i.test(id);
const variant = id => /\b(hc|hardcore|ssf)\b/i.test(id);
const pickDefault = leagues => (leagues.find(l => !permanent(l.id) && !variant(l.id)) ||
  leagues.find(l => /^standard$/i.test(l.id)) || leagues[0]);

async function publish() {
  const cachePath = '.http-cache/upstream.json';
  let cache;
  try {
    cache = new Map(JSON.parse(await fs.readFile(cachePath, 'utf8')));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    cache = new Map();
  }
  const server = createEconomyServer({ userAgent: process.env.EXILE_DESK_ECONOMY_USER_AGENT, cache });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    const listed = await fetch(origin + '/leagues');
    if (!listed.ok) throw new Error('League list failed: ' + listed.status);
    const all = (await listed.json()).filter(l => l && l.id && slug(l.id));
    if (!all.length) throw new Error('No economy leagues');
    const first = pickDefault(all);
    // Default first, then the rest (Standard etc.); a failed extra league keeps its previous file.
    const ordered = [first, ...all.filter(l => l !== first)].slice(0, MAX_LEAGUES);
    await fs.mkdir('public', { recursive: true });
    await fs.mkdir('.http-cache', { recursive: true });
    const published = [];
    let defaultData;
    for (const league of ordered) {
      const file = 'economy-' + slug(league.id) + '.json';
      let data = null;
      try {
        const response = await fetch(origin + '/economy?league=' + encodeURIComponent(league.id));
        if (response.ok) data = await response.json();
      } catch (error) { console.error(league.id, error.message); }
      if (!complete(data)) {
        if (league === first) throw new Error('Incomplete snapshot for ' + league.id);
        try {
          const previous = await fetch(PAGES + file);
          if (previous.ok) data = await previous.json();
        } catch { /* nothing to keep */ }
        if (!complete(data)) { console.error('Skipping', league.id); continue; }
        console.error('Kept previous', league.id);
      }
      await fs.writeFile('public/' + file, JSON.stringify(data));
      published.push({ id: league.id, name: league.name || league.id, file });
      if (league === first) defaultData = data;
      console.log(league.id, data.items.length, 'prices');
    }
    await fs.writeFile(cachePath, JSON.stringify([...cache]));
    await fs.writeFile('public/economy.json', JSON.stringify(defaultData));
    await fs.writeFile('public/leagues.json', JSON.stringify({ default: first.id, leagues: published, updated: new Date().toISOString() }));
    await fs.writeFile('public/index.html', '<!doctype html><meta charset=utf-8><title>Exile Desk Economy</title><a href=economy.json>Economy snapshot</a> · <a href=leagues.json>Leagues</a>');
  } finally {
    server.close();
  }
}
publish().catch(error => { console.error(error); process.exitCode = 1; });
