// Step 1: read every poidh v3 bounty and claim straight from the contracts.
import { CHAINS, MULTICALL3 } from './config.mjs';
import { poidhAbi } from './abi.mjs';
import { client, retry, writeJson, RAW } from './lib.mjs';
import path from 'node:path';

const BATCH = 60;

async function multiRead(c, poidh, fn, ids, label) {
  const out = [];
  for (let i = 0; i < ids.length; i += BATCH) {
    const slice = ids.slice(i, i + BATCH);
    const res = await retry(() => c.multicall({
      multicallAddress: MULTICALL3,
      allowFailure: true,
      contracts: slice.map((id) => ({ address: poidh, abi: poidhAbi, functionName: fn, args: [BigInt(id)] })),
    }), 6, `${label} ${fn} ${slice[0]}`);
    res.forEach((r, k) => out.push({ id: slice[k], ok: r.status === 'success', v: r.result }));
    if ((i / BATCH) % 20 === 0) console.log(`  ${label} ${fn} ${Math.min(i + BATCH, ids.length)}/${ids.length}`);
  }
  return out;
}

export async function run() {
  const all = { generatedAt: new Date().toISOString(), chains: {} };
  for (const [name, ch] of Object.entries(CHAINS)) {
    const c = client(ch);
    const [bc, cc, fee, head] = await Promise.all([
      retry(() => c.readContract({ address: ch.poidh, abi: poidhAbi, functionName: 'bountyCounter' }), 5, name),
      retry(() => c.readContract({ address: ch.poidh, abi: poidhAbi, functionName: 'claimCounter' }), 5, name),
      retry(() => c.readContract({ address: ch.poidh, abi: poidhAbi, functionName: 'FEE_BPS' }), 5, name),
      retry(() => c.getBlock(), 5, name),
    ]);
    console.log(`${name}: bountyCounter=${bc} claimCounter=${cc} fee=${fee}bps block=${head.number}`);
    const bIds = Array.from({ length: Number(bc) }, (_, i) => i);
    const bounties = (await multiRead(c, ch.poidh, 'bounties', bIds, name))
      .filter((r) => r.ok && r.v && Number(r.v[6]) > 0)
      .map(({ v }) => ({
        chain: name, id: Number(v[0]), frontendId: Number(v[0]) + ch.v2Offset,
        issuer: v[1].toLowerCase(), title: v[2], description: v[3],
        amountWei: v[4].toString(), claimer: v[5].toLowerCase(), createdAt: Number(v[6]), claimId: Number(v[7]),
      }));
    // Claim ids continue the v2 numbering, so empty slots below the first v3 claim are skipped.
    const cIds = [];
    for (let i = Number(cc) - 1; i >= 0; i--) cIds.push(i);
    const claims = [];
    let emptyRun = 0;
    for (let i = 0; i < cIds.length; i += BATCH * 10) {
      const part = await multiRead(c, ch.poidh, 'claims', cIds.slice(i, i + BATCH * 10), name);
      let got = 0;
      for (const { ok, v } of part) {
        if (!ok || !v || Number(v[6]) === 0) continue;
        got++;
        claims.push({
          chain: name, id: Number(v[0]), issuer: v[1].toLowerCase(), bountyId: Number(v[2]),
          bountyFrontendId: Number(v[2]) + ch.v2Offset, bountyIssuer: v[3].toLowerCase(),
          title: v[4], description: v[5], createdAt: Number(v[6]), accepted: v[7],
        });
      }
      emptyRun = got === 0 ? emptyRun + 1 : 0;
      if (emptyRun >= 2) { console.log(`  ${name}: reached the start of v3 claims`); break; }
    }
    all.chains[name] = {
      chainId: ch.id, contract: ch.poidh, bountyCounter: Number(bc), claimCounter: Number(cc),
      feeBps: Number(fee), headBlock: head.number.toString(), headTime: Number(head.timestamp),
      bounties, claims,
    };
    console.log(`${name}: ${bounties.length} bounties, ${claims.length} claims`);
  }
  writeJson(path.join(RAW, 'chain.json'), all);
  return all;
}

if (import.meta.url === `file://${process.argv[1]}`) run().catch((e) => { console.error(e); process.exit(1); });
