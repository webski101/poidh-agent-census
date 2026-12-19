// Step 2b: x402-style payments. x402 settles USDC through EIP-3009
// transferWithAuthorization, which emits AuthorizationUsed(authorizer, nonce) on the
// USDC contract. We scan Base USDC for those events signed by candidate wallets from
// August 2026 (before agent activity took off) to today.
// (EIP-3009 has other uses too, so this is an infrastructure signal, not proof of x402.)
import path from 'node:path';
import { keccak256, toHex, pad } from 'viem';
import { CHAINS } from './config.mjs';
import { readJson, writeJson, RAW, sleep } from './lib.mjs';
import { textSignals } from './signals.mjs';

const TOPIC0 = keccak256(toHex('AuthorizationUsed(address,bytes32)'));
const SCAN_FROM = Date.UTC(2026, 7, 1) / 1000;
const BUDGET_MS = Number(process.env.X402_BUDGET_MS || 9 * 60 * 1000);
const TOP_N = Number(process.env.X402_TOP_N || 100);

async function rpc(url, method, params) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 25000);
  try {
    const r = await fetch(url, { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    const j = await r.json();
    if (j.error) throw new Error(j.error.message || 'rpc error');
    return j.result;
  } finally { clearTimeout(t); }
}
// try every public RPC in turn; return the first answer
async function any(rpcs, method, params) {
  let err;
  for (const u of rpcs) { try { return await rpc(u, method, params); } catch (e) { err = e; } }
  throw err;
}

export async function run(chainData) {
  chainData ||= readJson(path.join(RAW, 'chain.json'));
  const n = {};
  const flagged = new Set();
  for (const d of Object.values(chainData.chains)) for (const c of d.claims) {
    n[c.issuer] = (n[c.issuer] || 0) + 1;
    const t = textSignals(c.title + '\n' + c.description);
    if (t.selfId || t.agentInfra) flagged.add(c.issuer);
  }
  const cand = [...new Set(Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, TOP_N).map(([a]) => a).concat([...flagged]))];
  const ch = CHAINS.base;
  const head = await any(ch.rpcs, 'eth_getBlockByNumber', ['latest', false]);
  const headNum = BigInt(head.number), headTs = Number(BigInt(head.timestamp));
  const from = headNum - BigInt(Math.floor((headTs - SCAN_FROM) / 2)); // Base: 2-second blocks
  const groups = [];
  for (let i = 0; i < cand.length; i += 100) groups.push(cand.slice(i, i + 100));
  const hits = {};
  let step = 10000n, cur = from, t0 = Date.now(), complete = true, fails = 0;
  while (cur <= headNum) {
    if (Date.now() - t0 > BUDGET_MS) { complete = false; break; }
    const to = cur + step - 1n > headNum ? headNum : cur + step - 1n;
    try {
      for (const g of groups) {
        const logs = await any(ch.rpcs, 'eth_getLogs', [{ address: ch.usdc, fromBlock: toHex(cur), toBlock: toHex(to), topics: [TOPIC0, g.map((a) => pad(a, { size: 32 }))] }]);
        for (const l of logs) {
          const a = ('0x' + l.topics[1].slice(26)).toLowerCase();
          (hits[a] ||= []).push({ block: Number(BigInt(l.blockNumber)), tx: l.transactionHash });
        }
      }
      cur = to + 1n; fails = 0;
      if (step < 50000n) step += 10000n;
    } catch (e) {
      fails++;
      if (step > 2000n) step /= 2n;
      else if (fails > 6) { console.warn('x402 scan stopped at', cur.toString(), e.message); complete = false; break; }
      await sleep(400);
    }
  }
  const out = { chain: 'base', since: new Date(SCAN_FROM * 1000).toISOString(), fromBlock: Number(from), toBlock: Number(cur - 1n), headBlock: Number(headNum), complete,
    coverage: Number(cur - from) / Number(headNum - from + 1n), candidates: cand.length, wallets: hits };
  console.log(`x402 scan: ${Object.keys(hits).length} wallets with EIP-3009 authorizations, ${(out.coverage * 100).toFixed(0)}% of blocks since Aug 1`);
  writeJson(path.join(RAW, 'x402.json'), out);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) run().catch((e) => { console.error(e); process.exit(1); });
