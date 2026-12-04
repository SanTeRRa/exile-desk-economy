'use strict';

const fs = require('node:fs/promises');
const { once } = require('node:events');
const { createEconomyServer } = require('./economy-server.cjs');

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
  try {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/economy');
    if (!response.ok) throw new Error('Snapshot request failed: ' + response.status);
    const data = await response.json();
    if (!data.league || !data.items.some(item => item.cat === 'currency') ||
        !data.items.some(item => item.cat.startsWith('u_'))) throw new Error('Incomplete snapshot');
    await fs.mkdir('public', { recursive: true });
    await fs.mkdir('.http-cache', { recursive: true });
    await fs.writeFile(cachePath, JSON.stringify([...cache]));
    await fs.writeFile('public/economy.json', JSON.stringify(data));
    await fs.writeFile('public/index.html', '<!doctype html><meta charset=utf-8><title>Exile Desk Economy</title><a href=economy.json>Economy snapshot</a>');
    console.log(data.league, data.items.length, 'prices');
  } finally {
    server.close();
  }
}
publish().catch(error => { console.error(error); process.exitCode = 1; });

