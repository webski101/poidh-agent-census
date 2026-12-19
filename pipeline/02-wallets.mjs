// Step 2: wallet facts from chain state: contract code (smart wallet / EIP-7702),
// transaction count, and ERC-8004 agent-identity ownership on every chain.
import { CHAINS, ERC8004_IDENTITY, MULTICALL3 } from './config.mjs';
import { erc721Abi } from './abi.mjs';
import { client, retry, writeJson, readJson, pool, RAW } from './lib.mjs';
import path from 'node:path';

export async function run(chainData) {
  chainData ||= readJson(path.join(RAW, 'chain.json'));
  const active = {}; // addr -> Set(chain)
  for (const [name, d] of Object.entries(chainData.chains)) {
    for (const b of d.bounties) (active[b.issuer] ||= new Set()).add(name);
    for (const c of d.claims) (active[c.issuer] ||= new Set()).add(name);
  }
  const addrs = Object.keys(active);
  console.log(`wallets: ${addrs.length}`);
  const wallets = Object.fromEntries(addrs.map((a) => [a, { address: a, chains: [...active[a]], code: {}, nonce: {}, erc8004: {} }]));

  for (const [name, ch] of Object.entries(CHAINS)) {
    const c = client(ch);
    // ERC-8004 identity NFTs held, for every wallet, on every chain (agent registries are cross-chain)
    for (let i = 0; i < addrs.length; i += 150) {
      const slice = addrs.slice(i, i + 150);
      const res = await retry(() => c.multicall({
        multicallAddress: MULTICALL3, allowFailure: true,
        contracts: slice.map((a) => ({ address: ERC8004_IDENTITY, abi: erc721Abi, functionName: 'balanceOf', args: [a] })),
      }), 5, `8004 ${name}`).catch(() => []);
      res.forEach((r, k) => { if (r.status === 'success') wallets[slice[k]].erc8004[name] = Number(r.result); });
    }
    const here = addrs.filter((a) => active[a].has(name));
    await pool(here, 8, async (a) => {
      const [code, nonce] = await Promise.all([
        retry(() => c.getCode({ address: a }), 4, 'code').catch(() => null),
        retry(() => c.getTransactionCount({ address: a }), 4, 'nonce').catch(() => null),
      ]);
      const hex = code && code !== '0x' ? code : '';
      wallets[a].code[name] = hex.startsWith('0xef0100') ? { kind: 'eip7702', delegate: '0x' + hex.slice(8, 48) }
        : hex ? { kind: 'contract', size: (hex.length - 2) / 2 } : { kind: 'eoa' };
      wallets[a].nonce[name] = nonce;
    });
    console.log(`${name}: code+nonce for ${here.length} wallets`);
  }
  writeJson(path.join(RAW, 'wallets.json'), wallets);
  return wallets;
}

if (import.meta.url === `file://${process.argv[1]}`) run().catch((e) => { console.error(e); process.exit(1); });
