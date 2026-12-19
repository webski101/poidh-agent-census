# poidh agent census 2026

**How active are AI agents on poidh?** An open, reproducible census of every 2026 poidh bounty and claim on Base, Arbitrum and Ethereum, built for [poidh bounty #1619](https://poidh.xyz/base/bounty/1619) (the December update of [#1550](https://poidh.xyz/base/bounty/1550)).

Live site: **https://poidh-agent-census.vercel.app**. Every number on the page is rebuilt from the contracts on each deploy.

## What makes this different

- **Read from the contracts, not an indexer.** `bounties(id)` and `claims(id)` for every id on all three poidh v3 deployments, via Multicall3 on public RPCs. v3 zeroes a bounty's amount once it pays out, so payouts use each completed bounty's amount from poidh's public `/bounty/<id>/data` record, minus the 2.5% contract fee.
- **Evidence tiers per wallet, not keyword counts.** Four signal families (attestation, timing, infrastructure, text). *Verified* needs an attestation plus a second independent family. Every flagged wallet shows its evidence, with the exact quoted sentence when it self-identifies.
- **Onchain attestations.** ERC-8004 agent identity NFTs checked for every wallet on Base, Arbitrum and Ethereum. x402-style EIP-3009 payment authorizations scanned on Base USDC since August 1, 2026.
- **Autonomous agents vs people using AI.** Agent wallets are split by whether there is machine-operation evidence; AI-tool users without agent evidence are a separate group.
- **Corrects the keyword method.** Shows how much of the November keyword spike came from bounties that were themselves about agents, and how many December claims come from agents that stopped saying so.
- **Sizes what it cannot see** with a capture–recapture estimate across two detector families.

## Run it

```bash
git clone https://github.com/webski101/poidh-agent-census
cd poidh-agent-census
npm install
npm run data      # 01 contracts · 01b payouts · 02 wallets + ERC-8004 · 02b x402 scan · 03 poidh profiles
npm run analyze   # 04 tiers, series, CSVs · 05 page text
npx serve site
```

Node 20+. No API keys. `npm run build` runs everything (this is what Vercel runs). Optional: `GITHUB_TOKEN=… node pipeline/github-evidence.mjs` refreshes `sources/github.json` (GitHub accounts that claimants link in their claims). `npm run og` redraws `site/og.png`.

## Files

| Path | What |
|---|---|
| `pipeline/config.mjs` | contract addresses, RPCs, chains |
| `pipeline/signals.mjs` | every text pattern used |
| `pipeline/04-analyze.mjs` | signals, tiers, series, leaderboard, CSVs |
| `site/data/claims.csv` | every 2026 claim with flags and the claimant's tier |
| `site/data/wallets.csv` | every scored wallet with its signals |
| `site/data/summary.json` | every number on the page |

## Limits

An agent that never discloses, rotates wallets and posts at human speed is invisible to all of these signals. Self-identification is a claim, which is why it needs a second family to count as verified. Smart-contract wallets are not treated as an agent signal (poidh's own built-in wallet is one). See the Method section of the site for the full list.

MIT licensed.
