'use strict';

const leaguesPath = 'leagues';
const groups = {
  currency: 'Currency', fragment: 'Fragments', abyss: 'Abyss', uncut: 'UncutGems',
  lineage: 'LineageSupportGems', essence: 'Essences', soulcore: 'SoulCores', idol: 'Idols',
  rune: 'Runes', omen: 'Ritual', expedition: 'Expedition', emotion: 'Delirium',
  catalyst: 'Breach', verisium: 'Verisium', u_weapon: 'UniqueWeapons',
  u_armour: 'UniqueArmours', u_acc: 'UniqueAccessories', u_flask: 'UniqueFlasks',
  u_charm: 'UniqueCharms', u_jewel: 'UniqueJewels', u_relic: 'UniqueSanctumRelics',
  u_tablet: 'UniqueTablets', p_tablet: 'PrecursorTablets'
};
const overviewPath = cat => cat.includes('_') ? 'stash/current/item/overview' : 'exchange/current/overview';
const positive = value => Number.isFinite(value) && value > 0;
const units = ['exalted', 'divine', 'chaos'];

function normalize(league, feeds) {
  const currency = feeds.currency?.body;
  const core = currency?.core;
  const rates = {};
  const againstPrimary = id => core?.primary === id ? 1 : core?.rates?.[id];
  const exalted = againstPrimary('exalted');
  for (const id of units) {
    const rate = againstPrimary(id);
    if (positive(rate) && positive(exalted)) rates[id] = exalted / rate;
  }
  const items = [];
  const categories = [];
  for (const [cat, feed] of Object.entries(feeds)) {
    const { body, updated } = feed;
    const unique = overviewPath(cat).startsWith('stash/');
    const primary = body.core?.primary || core?.primary;
    const factor = primary === body.core?.primary && body.core?.rates?.exalted
      ? body.core.rates.exalted : exalted / againstPrimary(primary);
    const metadata = new Map([...(body.core?.items || []), ...(body.items || [])].map(item => [item.id, item]));
    categories.push({ id: cat, name: groups[cat] });
    for (const line of body.lines || []) {
      const meta = unique ? line : metadata.get(line.id);
      if (!meta?.name || !positive(factor) || !positive(line.primaryValue)) continue;
      const trend = line.sparkline || line.sparkLine;
      items.push({
        id: line.detailsId || line.id, cat, name: meta.name, base: line.baseType,
        variant: line.variant, corrupted: line.corrupted,
        icon: meta.icon || (meta.image?.startsWith('/gen/image/') ? 'https://web.poecdn.com' + meta.image : undefined),
        price: line.primaryValue * factor, src: 'ninja', updated,
        listed: line.listingCount, spark: trend?.data, change: trend?.totalChange,
        vol: positive(line.volumePrimaryValue) ? line.volumePrimaryValue * factor : null
      });
    }
  }
  return { league, items, rates, categories, updated: feeds.currency?.updated, source: 'poe.ninja PoE2' };
}

module.exports = { leaguesPath, groups, overviewPath, positive, normalize };
