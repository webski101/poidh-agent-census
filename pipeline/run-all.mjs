import { run as chain } from './01-chain.mjs';
import { run as wallets } from './02-wallets.mjs';
import { run as payouts } from './01b-payouts.mjs';
import { run as x402 } from './02b-x402.mjs';
import { run as offchain } from './03-offchain.mjs';
const t0 = Date.now();
const c = await chain();
// poidh.xyz calls (profiles, then payouts) run one after the other to stay under its rate limit
const poidhCalls = async () => { await offchain(c); await payouts(c).catch((e) => console.warn('payout step failed:', e.message)); };
await Promise.all([poidhCalls(), wallets(c), x402(c).catch((e) => console.warn('x402 step failed:', e.message))]);
console.log(`data pipeline done in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
