// Step 3: off-chain enrichment for the most active and the flagged wallets.
//  - poidh.xyz /account/<address>/data: public profile (name, Farcaster, X)
import { POIDH_API } from './config.mjs';
import { readJson, writeJson, pool, fetchJson, RAW } from './lib.mjs';
import { textSignals } from './signals.mjs';
import path from 'node:path';

const TOP_N = Number(process.env.TOP_N || 300);

export async function run(chainData) {
  chainData ||= readJson(path.join(RAW, 'chain.json'));
  const stats = {};
  for (const d of Object.values(chainData.chains)) {
    for (const c of d.claims) {
      const s = (stats[c.issuer] ||= { n: 0, flagged: false, chains: new Set() });
      s.n++; s.chains.add(c.chain);
      const t = textSignals(c.title + '\n' + c.description);
      if (t.selfId || t.agentWord || t.aiTool) s.flagged = true;
    }
    for (const b of d.bounties) {
      const s = (stats[b.issuer] ||= { n: 0, flagged: false, chains: new Set() });
      s.chains.add(b.chain);
      const t = textSignals(b.title + '\n' + b.description);
      if (t.selfId || t.agentWord) s.flagged = true;
    }
  }
  const ranked = Object.entries(stats).sort((a, b) => b[1].n - a[1].n);
  const pick = new Set(ranked.slice(0, TOP_N).map(([a]) => a));
  for (const [a, s] of ranked) if (s.flagged && s.n >= 1) pick.add(a);
  const list = [...pick];
  console.log(`offchain enrichment for ${list.length} wallets`);

  const prev = readJson(path.join(RAW, 'offchain.json'), {});
  const out = {};
  await pool(list, 3, async (a) => {
    if (prev[a]?.complete) { out[a] = prev[a]; return; }
    const rec = { address: a, profile: null, complete: true };
    const p = await fetchJson(`${POIDH_API}/account/${a}/data`, { timeout: 45000 });
    if (p && p.profile) {
      rec.profile = {
        name: p.profile.name, farcaster: p.profile.farcasterHandle, twitter: p.profile.twitterHandle,
        poidhScore: p.poidhScore ?? null,
      };
    } else if (p === undefined) rec.complete = false;
    out[a] = rec;
  });
  writeJson(path.join(RAW, 'offchain.json'), out);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) run().catch((e) => { console.error(e); process.exit(1); });
