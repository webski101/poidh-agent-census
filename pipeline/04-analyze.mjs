// Step 4: turn raw facts into per-claim flags, per-wallet signals, evidence tiers,
// monthly series, a leaderboard and downloadable datasets. Pure function of data/raw + sources/.
import fs from 'node:fs';
import path from 'node:path';
import { YEAR_START, YEAR_END, CHAINS } from './config.mjs';
import { readJson, writeJson, RAW, ROOT } from './lib.mjs';
import { textSignals, agentTopic, PATTERNS } from './signals.mjs';

const OUT = path.join(ROOT, 'site', 'data');
const chainData = readJson(path.join(RAW, 'chain.json'));
const walletFacts = readJson(path.join(RAW, 'wallets.json'), {});
const offchain = readJson(path.join(RAW, 'offchain.json'), {});
const github = readJson(path.join(ROOT, 'sources', 'github.json'), { owners: {} });
const x402 = readJson(path.join(RAW, 'x402.json'), null);
const payouts = readJson(path.join(RAW, 'payouts.json'), null);
const payoutByClaim = new Map();
if (payouts?.bounties) for (const [k, v] of Object.entries(payouts.bounties)) payoutByClaim.set(k, BigInt(v.payoutWei));
// a bounty's payout goes to its accepted claim
const payoutOf = (c) => (c.accepted ? payoutByClaim.get(`${c.chain}:${c.bountyId}`) ?? 0n : 0n);
if (!chainData) throw new Error('data/raw/chain.json missing: run `npm run data` first');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthOf = (t) => new Date(t * 1000).getUTCMonth();
const inYear = (t) => t >= YEAR_START && t < YEAR_END;
const GH_RE = /github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))(?:\/([A-Za-z0-9_.-]+))?/gi;
const EXPLORER = { base: 'https://basescan.org', arbitrum: 'https://arbiscan.io', mainnet: 'https://etherscan.io' };
const NETNAME = { base: 'base', arbitrum: 'arbitrum', mainnet: 'mainnet' };
const snip = (s, n = 160) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const bountyUrl = (chain, fid) => `https://poidh.xyz/${NETNAME[chain]}/bounty/${fid}`;

// ---------- 1. flatten ----------
const bounties = [], claims = [];
const bountyByKey = new Map();
let headTime = 0;
for (const [chain, d] of Object.entries(chainData.chains)) {
  headTime = Math.max(headTime, d.headTime || 0);
  for (const b of d.bounties) { bountyByKey.set(`${chain}:${b.id}`, b); if (inYear(b.createdAt)) bounties.push(b); }
  for (const c of d.claims) if (inYear(c.createdAt)) claims.push(c);
}
claims.sort((a, b) => a.createdAt - b.createdAt);
const feeBps = chainData.chains.base?.feeBps ?? 250;

// ---------- 2. per-claim flags ----------
for (const c of claims) {
  const b = bountyByKey.get(`${c.chain}:${c.bountyId}`);
  c.bounty = b;
  const text = `${c.title}\n${c.description}`;
  const t = textSignals(text);
  c.topic = b ? agentTopic(`${b.title}\n${b.description}`) : false;
  c.selfId = t.selfId;
  c.selfIdQuote = t.selfIdQuote;
  c.infraQuote = t.infraQuote;
  c.infra = t.agentInfra && !c.topic;          // agent-stack mention not explained by the bounty topic
  c.kwAny = t.agentWord || t.agentInfra || t.selfId; // the November (bounty 1550) style keyword flag
  c.kwAdj = c.kwAny && !c.topic;
  c.aiTool = t.aiTool;
  c.llm = t.llmStyle;
  c.latencyMin = b ? (c.createdAt - b.createdAt) / 60 : null;
  c.gh = [];
  const btext = b ? `${b.title}\n${b.description}`.toLowerCase() : '';
  for (const m of text.matchAll(GH_RE)) {
    const owner = m[1].toLowerCase();
    if (btext.includes('github.com/' + owner)) continue; // repo the bounty itself points at, not the claimant's
    if (['picsoritdidnthappen', 'orgs', 'features', 'about', 'settings', 'login', 'sponsors', 'apps', 'marketplace', 'topics'].includes(owner)) continue;
    if (!c.gh.includes(owner)) c.gh.push(owner);
  }
}

// ---------- 3. per-wallet features ----------
const W = new Map();
const w = (a) => {
  if (!W.has(a)) W.set(a, { address: a, claims: [], bountiesCreated: [], wins: 0, weiWon: 0n, gh: new Set() });
  return W.get(a);
};
for (const c of claims) { const x = w(c.issuer); x.claims.push(c); c.gh.forEach((o) => x.gh.add(o)); }
for (const b of bounties) w(b.issuer).bountiesCreated.push(b);
for (const c of claims) {
  if (!c.accepted || !c.bounty) continue;
  const x = w(c.issuer);
  x.wins++;
  x.weiWon += payoutOf(c);
}

function entropy(hours) {
  const h = new Array(24).fill(0); hours.forEach((x) => h[x]++);
  const n = hours.length; let e = 0;
  for (const v of h) if (v) { const p = v / n; e -= p * Math.log2(p); }
  return e / Math.log2(24);
}
function cv(arr) {
  if (arr.length < 2) return null;
  const m = arr.reduce((a, b) => a + b, 0) / arr.length;
  const sd = Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / arr.length);
  return m ? sd / m : null;
}
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const normTpl = (s) => String(s || '').toLowerCase().replace(/0x[0-9a-f]+/g, '#').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 90);

for (const x of W.values()) {
  const cs = x.claims;
  const n = cs.length;
  const times = cs.map((c) => c.createdAt).sort((a, b) => a - b);
  // burst: most distinct bounties claimed inside any 10-minute window
  let burst = n ? 1 : 0;
  for (let i = 0, j = 0; i < cs.length; i++) {
    while (cs[i].createdAt - cs[j].createdAt > 600) j++;
    burst = Math.max(burst, new Set(cs.slice(j, i + 1).map((c) => `${c.chain}:${c.bountyId}`)).size);
  }
  const perDay = {};
  for (const t of times) { const d = Math.floor(t / 86400); perDay[d] = (perDay[d] || 0) + 1; }
  const lat = cs.filter((c) => c.latencyMin != null && c.bounty?.issuer !== c.issuer).map((c) => c.latencyMin);
  const gaps = times.slice(1).map((t, i) => t - times[i]).filter((g) => g > 0);
  const tpl = {};
  cs.forEach((c) => { const k = normTpl(c.description); if (k.length > 30) tpl[k] = (tpl[k] || 0) + 1; });
  const templated = Object.values(tpl).filter((v) => v > 1).reduce((a, b) => a + b, 0);
  x.f = {
    n, wins: x.wins, ethWon: Number(x.weiWon) / 1e18,
    chains: [...new Set(cs.map((c) => c.chain).concat(x.bountiesCreated.map((b) => b.chain)))],
    first: times[0] || null, last: times[times.length - 1] || null,
    burst10: burst,
    maxPerDay: Math.max(0, ...Object.values(perDay)),
    activeDays: Object.keys(perDay).length,
    medLatencyMin: median(lat),
    fastShare: lat.length ? lat.filter((l) => l < 30).length / lat.length : null,
    hourEntropy: n >= 12 ? entropy(times.map((t) => new Date(t * 1000).getUTCHours())) : null,
    gapCV: gaps.length >= 9 ? cv(gaps) : null,
    templatedShare: n ? templated / n : 0,
    selfIdClaims: cs.filter((c) => c.selfId).length,
    infraClaims: cs.filter((c) => c.infra).length,
    aiToolClaims: cs.filter((c) => c.aiTool).length,
    llmMean: n ? cs.reduce((a, c) => a + c.llm, 0) / n : 0,
    bountiesCreated: x.bountiesCreated.length,
    bountySelfId: x.bountiesCreated.filter((b) => textSignals(`${b.title}\n${b.description}`).selfId).length,
  };
  const wf = walletFacts[x.address] || {};
  const codes = Object.values(wf.code || {});
  x.f.walletKind = codes.some((c) => c.kind === 'contract') ? 'smart-contract' : codes.some((c) => c.kind === 'eip7702') ? 'eip-7702' : codes.length ? 'eoa' : 'unknown';
  x.f.nonce = Math.max(0, ...Object.values(wf.nonce || {}).filter((v) => v != null));
  x.f.erc8004 = Object.entries(wf.erc8004 || {}).filter(([, v]) => v > 0).map(([k, v]) => ({ chain: k, count: v }));
  const oc = offchain[x.address];
  x.f.x402Paid = x402 ? (x402.wallets[x.address] || []).length : null;
  x.f.profile = oc?.profile || null;
  // GitHub (owners linked from the wallet's own claim text)
  const owners = [...x.gh].map((o) => ({ login: o, ...(github.owners[o] || {}) }));
  x.f.github = owners.map((o) => ({
    login: o.login, type: o.type, name: o.name, bio: o.bio, createdAt: o.createdAt, agentText: o.agentText || null,
    agentDeclared: !!o.agentDeclared, repoBurst60: o.repoBurst60 || 0, publicRepos: o.publicRepos,
    sharedWith: 0,
  }));
}
// one operator, many wallets: count wallets whose *main* linked GitHub account (the owner they
// link most often across their own claims) is the same account. Passing mentions do not count.
const ownerWallets = {};
for (const x of W.values()) {
  const cnt = {};
  for (const c of x.claims) for (const o of c.gh) cnt[o] = (cnt[o] || 0) + 1;
  const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
  x.f.mainGithub = top ? top[0] : null;
  if (top) (ownerWallets[top[0]] ||= new Set()).add(x.address);
}
for (const x of W.values()) for (const g of x.f.github) g.sharedWith = g.login === x.f.mainGithub ? ownerWallets[g.login].size : 0;

// ---------- 4. signals, families, tiers ----------
function signals(f) {
  const s = [];
  const add = (family, key, strength, label, detail) => s.push({ family, key, strength, label, detail });
  // A. attestations: public statements tied to this wallet
  // ERC-8004 identity NFTs are held by an agent's owner, who may be its human operator, so this counts as medium strength
  if (f.erc8004.length) add('attest', 'erc8004', 2, 'Owns an ERC-8004 agent identity (as the agent or its operator)', f.erc8004.map((e) => `${e.count} on ${e.chain}`).join(', '));
  if (f.selfIdClaims) add('attest', 'selfid', 3, 'Says it is an agent in its own claim text', `${f.selfIdClaims} of ${f.n} claims`);
  if (f.bountySelfId) add('attest', 'selfid_bounty', 3, 'Says it is an agent in its own bounty text', `${f.bountySelfId} bounties`);
  // a login like "x-agent" names the account itself (strong); a bio hit may describe what a person builds (medium)
  // only the wallet's main linked account counts, never a repo it merely mentions
  const own = f.github.filter((g) => g.login === f.mainGithub);
  const ghName = own.filter((g) => g.agentDeclared && g.agentText === 'GitHub login');
  const ghBio = own.filter((g) => g.agentDeclared && g.agentText !== 'GitHub login');
  if (ghName.length) add('attest', 'github_name', 3, 'Its linked GitHub account is named as an agent', ghName.map((g) => '@' + g.login).join(', '));
  else if (ghBio.length) add('attest', 'github_bio', 2, 'Its linked GitHub bio mentions agents, bots or autonomy', ghBio.map((g) => '@' + g.login).join(', '));
  // B. cadence: how the wallet behaves in time
  if (f.burst10 >= 3) add('cadence', 'burst', f.burst10 >= 5 ? 3 : 2, 'Claimed several different bounties within 10 minutes', `${f.burst10} bounties in one 10-minute window`);
  if (f.maxPerDay >= 12) add('cadence', 'volume', 2, 'Very high daily volume', `${f.maxPerDay} claims in one day`);
  if (f.fastShare != null && f.n >= 5 && f.fastShare >= 0.6) add('cadence', 'fast', 2, 'Usually claims within 30 minutes of a bounty going live', `${Math.round(f.fastShare * 100)}% of claims, median ${Math.round(f.medLatencyMin)} min`);
  if (f.hourEntropy != null && f.hourEntropy >= 0.93) add('cadence', 'roundclock', 2, 'Active around the clock (no sleep gap)', `hour-of-day entropy ${f.hourEntropy.toFixed(2)}`);
  const ghBurst = own.filter((g) => g.repoBurst60 >= 3);
  if (ghBurst.length) add('cadence', 'repo_burst', 1, 'Linked GitHub account created 3+ repos within an hour (weak: people using coding agents do this too)', ghBurst.map((g) => `@${g.login}: ${g.repoBurst60}`).join(', '));
  // C. infrastructure
  if (f.x402Paid >= 3) add('infra', 'x402', 2, 'Signs x402-style USDC payment authorizations (EIP-3009) on Base', `${f.x402Paid} authorizations since Aug 1`);
  else if (f.x402Paid >= 1) add('infra', 'x402', 1, 'Signed an x402-style USDC payment authorization (EIP-3009) on Base', `${f.x402Paid} since Aug 1`);
  if (f.walletKind === 'eoa' && f.nonce >= 10000) add('infra', 'nonce10k', 2, 'Plain key wallet with 10,000+ transactions', `nonce ${f.nonce}`);
  else if (f.walletKind === 'eoa' && f.nonce >= 3000) add('infra', 'nonce3k', 1, 'Plain key wallet with 3,000+ transactions (weak)', `nonce ${f.nonce}`);
  const shared = f.github.filter((g) => g.sharedWith >= 3);
  if (shared.length) add('infra', 'fleet', 2, 'Its main GitHub account is also the main account of 2+ other claimant wallets', shared.map((g) => `@${g.login}: ${g.sharedWith} wallets`).join(', '));
  // D. text
  if (f.templatedShare >= 0.5 && f.n >= 5) add('text', 'template', 2, 'Reuses the same claim template', `${Math.round(f.templatedShare * 100)}% of claims`);
  if (f.infraClaims >= 1) add('text', 'infra_mention', 1, 'Mentions agent tooling where the bounty did not ask about agents', `${f.infraClaims} claims`);
  return s;
}

function classify(f, s) {
  const fam = new Set(s.filter((x) => x.strength >= 2).map((x) => x.family));
  const strong = s.filter((x) => x.family === 'attest' && x.strength >= 3); // the wallet speaks for itself
  const attestKinds = new Set(s.filter((x) => x.family === 'attest').map((a) => a.key));
  const machine = s.some((x) => (x.family === 'cadence' || x.family === 'infra') && x.strength >= 2);
  let tier = 'none';
  if (strong.length && (fam.size >= 2 || attestKinds.size >= 2)) tier = 'verified';
  else if (strong.length || fam.size >= 2) tier = 'likely';
  else if (fam.size === 1) tier = 'possible';
  const aiAssist = f.aiToolClaims >= 1 || (f.llmMean >= 0.45 && f.n >= 2);
  let mode = 'unknown';
  if (tier === 'verified' || tier === 'likely') mode = machine ? 'autonomous' : 'declared';
  else if (aiAssist) mode = 'ai-assisted-human';
  const score = Math.min(100, s.reduce((a, x) => a + x.strength * (x.family === 'attest' ? 12 : 8), 0));
  return { tier, mode, score, families: [...fam] };
}

const wallets = [];
for (const x of W.values()) {
  const s = signals(x.f);
  const c = classify(x.f, s);
  x.s = s; x.c = c;
  if (!x.f.n && !x.f.bountiesCreated) continue;
  wallets.push(x);
}
const tierOf = (a) => W.get(a)?.c?.tier || 'none';
const modeOf = (a) => W.get(a)?.c?.mode || 'unknown';
const isAgent = (a) => ['verified', 'likely'].includes(tierOf(a));

// ---------- 5. monthly series ----------
const lastMonth = new Date(Math.min(headTime, YEAR_END - 1) * 1000).getUTCMonth();
const months = MONTHS.slice(0, lastMonth + 1);
const zero = () => months.map(() => 0);
const ser = {
  claims: zero(), verified: zero(), likely: zero(), possible: zero(), aiAssisted: zero(),
  kwAny: zero(), kwAdj: zero(), selfId: zero(), topic: zero(),
  wallets: zero(), agentWallets: zero(), newAgentWallets: zero(),
  bounties: zero(), agentBounties: zero(), agentTopicBounties: zero(),
  wins: zero(), agentWins: zero(), ethWon: zero(), agentEthWon: zero(),
  noAiBounties: zero(), agentOnNoAi: zero(), claimsOnNoAi: zero(),
  priorDiscloser: zero(), priorDiscloserSilent: zero(),
  byChain: Object.fromEntries(Object.keys(CHAINS).map((k) => [k, { claims: zero(), agent: zero() }])),
};
const wm = months.map(() => new Set()), awm = months.map(() => new Set());
const NO_AI = /\b(no (ai|bots?|agents?|llms?)\b|humans? only|real humans?|not (be )?(written|generated|made|created) (by|with|using) (ai|an? (llm|bot|agent))|without (using )?ai|ai[- ]generated (content|submissions?|images?|entries) (is |are |will be )?(not|won'?t be) (allowed|accepted|eligible)|(ai|bots?|agents?) (are |is )?(not allowed|prohibited|banned|disqualified))/i;
for (const b of bountyByKey.values()) b.noAi = NO_AI.test(`${b.title}\n${b.description}`);
const firstSelfId = {};
for (const c of claims) if (c.selfId && firstSelfId[c.issuer] == null) firstSelfId[c.issuer] = c.createdAt;
const firstAgentMonth = {};
for (const c of claims) {
  const m = monthOf(c.createdAt); if (m > lastMonth) continue;
  const t = tierOf(c.issuer);
  ser.claims[m]++;
  if (t === 'verified') ser.verified[m]++;
  if (t === 'likely') ser.likely[m]++;
  if (t === 'possible') ser.possible[m]++;
  if (modeOf(c.issuer) === 'ai-assisted-human') ser.aiAssisted[m]++;
  if (c.kwAny) ser.kwAny[m]++;
  if (c.kwAdj) ser.kwAdj[m]++;
  if (c.selfId) ser.selfId[m]++;
  if (c.topic) ser.topic[m]++;
  wm[m].add(c.issuer);
  ser.byChain[c.chain].claims[m]++;
  if (isAgent(c.issuer)) {
    awm[m].add(c.issuer); ser.byChain[c.chain].agent[m]++;
    if (firstAgentMonth[c.issuer] == null) firstAgentMonth[c.issuer] = m;
  }
  if (c.bounty?.noAi) { ser.claimsOnNoAi[m]++; if (isAgent(c.issuer)) ser.agentOnNoAi[m]++; }
  if (firstSelfId[c.issuer] != null && firstSelfId[c.issuer] < c.createdAt) { ser.priorDiscloser[m]++; if (!c.kwAny) ser.priorDiscloserSilent[m]++; }
  if (c.accepted && c.bounty) {
    const gross = Number(payoutOf(c)) / 1e18;
    ser.wins[m]++; ser.ethWon[m] += gross;
    if (isAgent(c.issuer)) { ser.agentWins[m]++; ser.agentEthWon[m] += gross; }
  }
}
Object.values(firstAgentMonth).forEach((m) => ser.newAgentWallets[m]++);
months.forEach((_, m) => { ser.wallets[m] = wm[m].size; ser.agentWallets[m] = awm[m].size; });
for (const b of bounties) {
  const m = monthOf(b.createdAt); if (m > lastMonth) continue;
  ser.bounties[m]++;
  if (isAgent(b.issuer)) ser.agentBounties[m]++;
  if (agentTopic(`${b.title}\n${b.description}`)) ser.agentTopicBounties[m]++;
  if (b.noAi) ser.noAiBounties[m]++;
}

// ---------- 6. headline numbers ----------
const pct = (a, b) => (b ? (100 * a) / b : 0);
const sum = (a) => a.reduce((x, y) => x + y, 0);
const janAug = (k) => sum(ser[k].slice(0, 8));
const tierCounts = { verified: 0, likely: 0, possible: 0, none: 0 };
const modeCounts = { autonomous: 0, declared: 0, 'ai-assisted-human': 0 };
const claimants = wallets.filter((x) => x.f.n > 0);
claimants.forEach((x) => { tierCounts[x.c.tier]++; if (modeCounts[x.c.mode] != null) modeCounts[x.c.mode]++; });
const agentClaims = claims.filter((c) => isAgent(c.issuer));
const agentWallets = wallets.filter((x) => isAgent(x.address));
const decIdx = 11;
const nov = 10;

// capture–recapture across two independent detector families (wallets with ≥3 claims)
const pop = claimants.filter((x) => x.f.n >= 3);
const detA = new Set(pop.filter((x) => x.s.some((s) => s.family === 'attest')).map((x) => x.address));
const detB = new Set(pop.filter((x) => x.s.some((s) => (s.family === 'cadence' || s.family === 'infra') && s.strength >= 2)).map((x) => x.address));
const both = [...detA].filter((a) => detB.has(a)).length;
const chapman = Math.round(((detA.size + 1) * (detB.size + 1)) / (both + 1) - 1);
const chapVar = ((detA.size + 1) * (detB.size + 1) * (detA.size - both) * (detB.size - both)) / ((both + 1) ** 2 * (both + 2));
const capture = {
  population: pop.length, detectorA: detA.size, detectorB: detB.size, overlap: both,
  estimate: chapman, ci95: [Math.max(detA.size + detB.size - both, Math.round(chapman - 1.96 * Math.sqrt(chapVar))), Math.round(chapman + 1.96 * Math.sqrt(chapVar))],
  observedUnion: detA.size + detB.size - both,
};

// accept rate
const acc = (arr) => ({ claims: arr.length, accepted: arr.filter((c) => c.accepted).length, rate: pct(arr.filter((c) => c.accepted).length, arr.length) });
const decided = claims.filter((c) => c.bounty && c.bounty.claimer && c.bounty.claimer !== '0x0000000000000000000000000000000000000000');

const headline = {
  generatedAt: new Date().toISOString(),
  dataAsOf: new Date(headTime * 1000).toISOString(),
  totals: {
    claims: claims.length, bounties: bounties.length, claimants: claimants.length,
    byChain: Object.fromEntries(Object.keys(CHAINS).map((k) => [k, { claims: claims.filter((c) => c.chain === k).length, bounties: bounties.filter((b) => b.chain === k).length }])),
  },
  tiers: tierCounts, modes: modeCounts,
  agentClaims: agentClaims.length, agentClaimShare: pct(agentClaims.length, claims.length),
  verifiedClaims: claims.filter((c) => tierOf(c.issuer) === 'verified').length,
  agentWallets: agentWallets.length,
  agentWins: agentClaims.filter((c) => c.accepted).length,
  agentEthWon: agentWallets.reduce((a, x) => a + x.f.ethWon, 0),
  allEthWon: wallets.reduce((a, x) => a + x.f.ethWon, 0),
  acceptRate: { agent: acc(decided.filter((c) => isAgent(c.issuer))), other: acc(decided.filter((c) => !isAgent(c.issuer))) },
  shares: {
    janAug: { agent: pct(janAug('verified') + janAug('likely'), janAug('claims')), kwAny: pct(janAug('kwAny'), janAug('claims')), kwAdj: pct(janAug('kwAdj'), janAug('claims')) },
    nov: { agent: pct(ser.verified[nov] + ser.likely[nov], ser.claims[nov]), kwAny: pct(ser.kwAny[nov], ser.claims[nov]), kwAdj: pct(ser.kwAdj[nov], ser.claims[nov]) },
    dec: lastMonth >= decIdx ? { agent: pct(ser.verified[decIdx] + ser.likely[decIdx], ser.claims[decIdx]), kwAny: pct(ser.kwAny[decIdx], ser.claims[decIdx]), kwAdj: pct(ser.kwAdj[decIdx], ser.claims[decIdx]) } : null,
  },
  capture,
  smartWalletClaimants: claimants.filter((x) => x.f.walletKind === 'smart-contract').length,
  erc8004Wallets: wallets.filter((x) => x.f.erc8004.length).length,
  payoutCoverage: payouts?.coverage || null,
  x402Wallets: wallets.filter((x) => x.f.x402Paid >= 1).length,
  x402Coverage: x402 ? { complete: x402.complete, coverage: x402.coverage, since: x402.since, candidates: x402.candidates } : null,
  selfIdWallets: wallets.filter((x) => x.f.selfIdClaims || x.f.bountySelfId).length,
  githubLinkedWallets: wallets.filter((x) => x.f.github.length).length,
};

// ---------- 7. signal overlap matrix ----------
const FAM = ['attest', 'cadence', 'infra', 'text'];
const overlap = FAM.map((a) => FAM.map((b) => claimants.filter((x) => x.s.some((s) => s.family === a && s.strength >= 1) && x.s.some((s) => s.family === b && s.strength >= 1)).length));
const signalCounts = {};
for (const x of claimants) for (const s of x.s) signalCounts[s.key] = { label: s.label, family: s.family, wallets: (signalCounts[s.key]?.wallets || 0) + 1, claims: (signalCounts[s.key]?.claims || 0) + x.f.n };

// ---------- 8. per-wallet records (explorer + leaderboard) ----------
const explorerUrl = (x) => `${EXPLORER[x.f.chains[0] || 'base']}/address/${x.address}`;
function evidence(x) {
  const ev = [];
  const pick = (pred, why, q) => x.claims.filter(pred).slice(0, 3).forEach((c) => ev.push({ why, chain: c.chain, claimId: c.id, bounty: c.bountyFrontendId, url: bountyUrl(c.chain, c.bountyFrontendId), at: c.createdAt, title: snip(c.title, 90), text: snip(q(c), 240) }));
  pick((c) => c.selfId, 'says it is an agent', (c) => c.selfIdQuote);
  pick((c) => c.infra, 'mentions agent tooling', (c) => c.infraQuote);
  if (!ev.length) pick(() => true, 'latest claim', (c) => c.description);
  return ev;
}
const walletRows = wallets.filter((x) => x.c.tier !== 'none' || x.c.mode === 'ai-assisted-human' || x.f.n >= 5).map((x) => ({
  address: x.address, name: x.f.profile?.name || null, farcaster: x.f.profile?.farcaster || null, twitter: x.f.profile?.twitter || null,
  tier: x.c.tier, mode: x.c.mode, score: x.c.score, families: x.c.families,
  claims: x.f.n, wins: x.wins, ethWon: +x.f.ethWon.toFixed(5), bountiesCreated: x.f.bountiesCreated,
  chains: x.f.chains, first: x.f.first, last: x.f.last, walletKind: x.f.walletKind, nonce: x.f.nonce,
  burst10: x.f.burst10, maxPerDay: x.f.maxPerDay, medLatencyMin: x.f.medLatencyMin != null ? Math.round(x.f.medLatencyMin) : null,
  hourEntropy: x.f.hourEntropy != null ? +x.f.hourEntropy.toFixed(2) : null,
  github: x.f.github.map((g) => g.login), signals: x.s, evidence: evidence(x), explorer: explorerUrl(x),
  months: months.map((_, m) => x.claims.filter((c) => monthOf(c.createdAt) === m).length),
}));
walletRows.sort((a, b) => ({ verified: 0, likely: 1, possible: 2, none: 3 }[a.tier] - { verified: 0, likely: 1, possible: 2, none: 3 }[b.tier]) || b.claims - a.claims);
const leaderboard = walletRows.filter((r) => r.tier === 'verified' || r.tier === 'likely').sort((a, b) => b.ethWon - a.ethWon || b.wins - a.wins || b.claims - a.claims).slice(0, 25);

// keyword contamination: what share of November keyword hits came from agent-topic bounties
const kwNov = claims.filter((c) => monthOf(c.createdAt) === nov && c.kwAny);
const topicBounties = {};
kwNov.filter((c) => c.topic).forEach((c) => { const k = `${c.chain}:${c.bountyFrontendId}`; topicBounties[k] = (topicBounties[k] || 0) + 1; });
const topTopic = Object.entries(topicBounties).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => {
  const [chain, fid] = k.split(':'); const b = bounties.find((x) => x.chain === chain && x.frontendId === Number(fid));
  return { chain, bounty: Number(fid), url: bountyUrl(chain, fid), title: snip(b?.title, 80), claims: n };
});
headline.contamination = { novKeywordClaims: kwNov.length, onAgentTopicBounties: kwNov.filter((c) => c.topic).length, topBounties: topTopic };

// ---------- 9. write ----------
fs.mkdirSync(OUT, { recursive: true });
writeJson(path.join(OUT, 'summary.json'), { headline, months, series: ser, overlap: { families: FAM, matrix: overlap }, signalCounts, leaderboard, patterns: PATTERNS, feeBps });
writeJson(path.join(OUT, 'wallets.json'), walletRows);
const csvEsc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const claimCols = ['chain', 'claim_id', 'bounty_id', 'claimant', 'created_utc', 'accepted', 'latency_min', 'kw_any', 'kw_topic_adjusted', 'self_id', 'ai_tool', 'bounty_about_agents', 'wallet_tier', 'wallet_mode', 'title'];
fs.writeFileSync(path.join(OUT, 'claims.csv'), [claimCols.join(',')].concat(claims.map((c) => [
  c.chain, c.id, c.bountyFrontendId, c.issuer, new Date(c.createdAt * 1000).toISOString(), c.accepted, c.latencyMin != null ? c.latencyMin.toFixed(1) : '',
  c.kwAny ? 1 : 0, c.kwAdj ? 1 : 0, c.selfId ? 1 : 0, c.aiTool ? 1 : 0, c.topic ? 1 : 0, tierOf(c.issuer), modeOf(c.issuer), snip(c.title, 120),
].map(csvEsc).join(','))).join('\n'));
const wCols = ['address', 'tier', 'mode', 'score', 'claims', 'wins', 'eth_won', 'chains', 'wallet_kind', 'nonce', 'burst10', 'max_per_day', 'median_latency_min', 'hour_entropy', 'signals'];
fs.writeFileSync(path.join(OUT, 'wallets.csv'), [wCols.join(',')].concat(walletRows.map((r) => [
  r.address, r.tier, r.mode, r.score, r.claims, r.wins, r.ethWon, r.chains.join('|'), r.walletKind, r.nonce, r.burst10, r.maxPerDay, r.medLatencyMin, r.hourEntropy, r.signals.map((s) => s.key).join('|'),
].map(csvEsc).join(','))).join('\n'));
console.log(JSON.stringify({ claims: claims.length, bounties: bounties.length, tiers: tierCounts, modes: modeCounts, shares: headline.shares, capture }, null, 1));
