// Step 1b: payouts. poidh v3 zeroes a bounty's amount on-chain once it pays out, so the
// paid amount is taken from poidh's own public record of each completed bounty
// (https://poidh.xyz/<chain>/bounty/<id>/data, field `amount`), minus the contract fee.
import path from 'node:path';
import { POIDH_API } from './config.mjs';
import { readJson, writeJson, pool, fetchJson, RAW } from './lib.mjs';

const ZERO = '0x0000000000000000000000000000000000000000';
const toWei = (v) => {
  if (v == null) return null;
  const s = String(v).trim();
  if (/^\d+$/.test(s)) return BigInt(s);
  if (/^\d*\.\d+$/.test(s)) { const [a, b] = s.split('.'); return BigInt(a || '0') * 10n ** 18n + BigInt((b + '0'.repeat(18)).slice(0, 18)); }
  return null;
};

export async function run(chainData) {
  chainData ||= readJson(path.join(RAW, 'chain.json'));
  const prev = readJson(path.join(RAW, 'payouts.json'), { bounties: {} });
  const out = { source: 'poidh.xyz bounty data endpoint', bounties: {} };
  const todo = [];
  for (const [chain, d] of Object.entries(chainData.chains)) {
    for (const b of d.bounties) if (b.claimer && b.claimer !== ZERO) todo.push({ chain, b, fee: d.feeBps });
  }
  let ok = 0;
  const t0 = Date.now(), BUDGET = Number(process.env.PAYOUT_BUDGET_MS || 12 * 60 * 1000);
  // poidh rate-limits bursts (HTTP 429), so go slowly and make a second pass for misses
  const one = async ({ chain, b, fee }) => {
    const key = `${chain}:${b.id}`;
    if (out.bounties[key] || Date.now() - t0 > BUDGET) return;
    if (prev.bounties?.[key]?.amountWei) { out.bounties[key] = prev.bounties[key]; ok++; return; }
    const j = await fetchJson(`${POIDH_API}/${chain}/bounty/${b.frontendId}/data`, { timeout: 45000, tries: 6 });
    const wei = toWei(j?.amount);
    if (wei == null) return;
    ok++;
    out.bounties[key] = { amountWei: wei.toString(), payoutWei: (wei - (wei * BigInt(fee)) / 10000n).toString(), priceUsd: j?.priceUsd ?? null, claimer: b.claimer };
  };
  for (let pass = 0; pass < 3 && ok < todo.length; pass++) {
    if (pass) await new Promise((r) => setTimeout(r, 20000));
    await pool(todo, 2, one);
  }
  out.coverage = { completed: todo.length, found: ok };
  console.log(`payouts: ${ok}/${todo.length} completed bounties priced`);
  writeJson(path.join(RAW, 'payouts.json'), out);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) run().catch((e) => { console.error(e); process.exit(1); });
