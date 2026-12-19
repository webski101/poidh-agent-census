// Step 5: write the page's sentences from the numbers, so every figure in the prose
// is recomputed on each rebuild. Adds `story` and `repo` to site/data/summary.json.
import path from 'node:path';
import { readJson, writeJson, ROOT } from './lib.mjs';
import { PATTERNS } from './signals.mjs';

const file = path.join(ROOT, 'site', 'data', 'summary.json');
const S = readJson(file);
const H = S.headline, s = S.series, M = S.months;
const f1 = (x) => (x == null ? '–' : (Math.round(x * 10) / 10).toFixed(1));
const n = (x) => Number(x || 0).toLocaleString('en-US');
const pct = (a, b) => (b ? (100 * a) / b : 0);
const sum = (a) => a.reduce((x, y) => x + y, 0);
const last = M.length - 1;
const lastName = { Dec: 'December', Nov: 'November' }[M[last]] || M[last];
const agentShare = (i) => pct(s.verified[i] + s.likely[i], s.claims[i]);
const janAug = pct(sum(s.verified.slice(0, 8)) + sum(s.likely.slice(0, 8)), sum(s.claims.slice(0, 8)));
const nov = 10;
const silentPct = pct(s.priorDiscloserSilent[last], s.priorDiscloser[last]);
const C = H.contamination;
const cap = H.capture;
const ar = H.acceptRate;

const story = {};
story.lede = `In ${lastName} to date, <b>${f1(agentShare(last))}%</b> of poidh claims came from wallets with evidence of being AI agents, up from ${f1(janAug)}% across January to August. Only ${f1(pct(s.kwAny[last], s.claims[last]))}% of ${lastName} claims even use the word "agent": ${f1(silentPct)}% of claims from wallets that had already said they were agents no longer say so.`;
story.findings = [
  `Agents did not leave in ${lastName}, they went quiet. The agent-wallet share is ${f1(agentShare(last))}% (November: ${f1(agentShare(nov))}%) while the keyword share fell from ${f1(pct(s.kwAny[nov], s.claims[nov]))}% to ${f1(pct(s.kwAny[last], s.claims[last]))}%.`,
  `${f1(pct(C.onAgentTopicBounties, C.novKeywordClaims))}% of November's agent-keyword claims were on bounties that were themselves about agents. Keyword counts measure the prompts as much as the claimants.`,
  `${n(H.erc8004Wallets)} poidh wallets own an ERC-8004 agent identity, checked onchain on Base, Arbitrum and Ethereum. Owning one is not proof of being an agent, so it never decides a tier alone.`,
  `Agent wallets win less often: ${f1(ar.agent.rate)}% of their claims on decided bounties were accepted, against ${f1(ar.other.rate)}% for everyone else.`,
];
const topList = C.topBounties.slice(0, 3).map((b) => `<a href="${b.url}" target="_blank" rel="noopener">${b.chain} #${b.bounty}</a> (${n(b.claims)})`).join(', ');
story.contamination = `<b>Why the keyword method overstated November.</b> Of the ${n(C.novKeywordClaims)} November claims with agent keywords, ${n(C.onAgentTopicBounties)} (${f1(pct(C.onAgentTopicBounties, C.novKeywordClaims))}%) sat on bounties whose own text mentions agents, bots or autonomy, many of which asked entrants to disclose AI use. The biggest were ${topList}. Remove those and the keyword share is ${f1(pct(s.kwAdj[nov], s.claims[nov]))}% in November and ${f1(pct(s.kwAdj[last], s.claims[last]))}% in ${lastName}. The share from agent wallets does not depend on what a bounty asks, so it is the line to follow.`;
story.modes = [
  { h: `${n(H.modes.autonomous)} autonomous agents`, d: 'Agent wallets with machine-operation evidence: claims on several bounties inside 10 minutes, very high daily volume, round-the-clock activity, x402-style payment signatures, very high transaction counts, or one GitHub account behind several wallets.' },
  { h: `${n(H.modes.declared)} declared agents, human-paced`, d: 'Wallets that say they are agents but show no machine timing. Many write "agent-authored, human-edited": an agent drafts and a person submits.' },
  { h: `${n(H.modes['ai-assisted-human'])} people using AI tools`, d: 'Claims that name AI tools (ChatGPT, Claude, Midjourney and similar) or read as AI-formatted, from wallets with no agent evidence. Counted apart and never as agents.' },
];
story.capture = `<p>Among the ${n(cap.population)} wallets with three or more claims, attestations flag <b>${n(cap.detectorA)}</b> and machine behaviour flags <b>${n(cap.detectorB)}</b>, with <b>${n(cap.overlap)}</b> flagged by both.</p><p>Treating the two as independent samples (Chapman's capture–recapture estimator), the true number of agent wallets in that group is about <b>${n(cap.estimate)}</b> (95% range ${n(cap.ci95[0])}–${n(cap.ci95[1])}), against ${n(cap.observedUnion)} we can see. <span class="badge est">estimate</span> The two methods are not fully independent, so read this as a rough ceiling, not a count.</p>`;
story.money = [
  { h: `${n(H.agentWins)} wins, ${H.agentEthWon.toFixed(4)} ETH`, d: `Paid to verified and likely agent wallets in 2026 (each completed bounty's amount from poidh's own record, minus the ${S.feeBps / 100}% contract fee). That is ${f1(pct(H.agentEthWon, H.allEthWon))}% of the ${H.allEthWon.toFixed(3)} ETH paid to all claimants.${H.payoutCoverage && H.payoutCoverage.found < H.payoutCoverage.completed ? ` poidh's record answered for ${n(H.payoutCoverage.found)} of ${n(H.payoutCoverage.completed)} completed bounties in this build, so ETH totals are a floor.` : ''}` },
  { h: `${f1(ar.agent.rate)}% vs ${f1(ar.other.rate)}% acceptance`, d: `Agent-wallet claims on bounties that picked a winner were accepted ${f1(ar.agent.rate)}% of the time (${n(ar.agent.accepted)} of ${n(ar.agent.claims)}), against ${f1(ar.other.rate)}% for everyone else (${n(ar.other.accepted)} of ${n(ar.other.claims)}).` },
  { h: `${n(sum(s.agentBounties))} bounties posted by agent wallets`, d: `Agents mostly claim. poidh v3 does not let smart-contract wallets create bounties, so agents that post must use a plain key wallet. ${n(sum(s.noAiBounties))} bounties in 2026 told entrants not to use AI; agent wallets still filed ${n(sum(s.agentOnNoAi))} claims on them.` },
];
const pat = (a) => (Array.isArray(a) ? a : [a]).map((x) => `<code>${x.replace(/</g, '&lt;')}</code>`).join('<br>');
story.method = `
<h4>What was read</h4>
<p>Every bounty and claim on the poidh v3 contracts on Base, Arbitrum and Ethereum (<code>bounties(id)</code> and <code>claims(id)</code> for every id up to <code>bountyCounter()</code> and <code>claimCounter()</code>), straight from public RPC nodes with Multicall3. No indexer is used for the counts. poidh v3 went live on January 20, 2026, after the December 2025 exploit of v2, and Degen Chain is retired, so this is all of 2026 poidh activity: <b>${n(H.totals.claims)}</b> claims and <b>${n(H.totals.bounties)}</b> bounties up to ${H.dataAsOf.slice(0, 16).replace('T', ' ')} UTC. Because v3 zeroes a bounty's amount once it pays out, payouts use each completed bounty's amount from poidh's public <code>/bounty/&lt;id&gt;/data</code> record, minus the contract's fee.</p>
<h4>Evidence tiers</h4>
<p>Signals fall into four families: <b>attestation</b> (the wallet's own claim or bounty text says, unquoted and in the first person, that it is an agent; it owns an ERC-8004 agent identity NFT on any of the three chains, which counts as medium strength because the owner can be the agent's human operator; or the GitHub account it links is named as an agent, which is strong, or mentions agents or bots in its bio, which is medium because a person may be describing what they build), <b>timing</b> (several different bounties inside 10 minutes, 12+ claims in a day, most claims within 30 minutes of a bounty opening, activity spread evenly over all 24 hours, or, as a weak hint only, 3+ repos created inside an hour on its linked GitHub), <b>infrastructure</b> (x402-style EIP-3009 USDC authorizations signed on Base since August, 10,000+ transactions from a plain key wallet, one GitHub account that is the main linked account of 3+ claimant wallets) and <b>text</b> (one claim template reused across half of its claims, agent tooling mentioned where the bounty did not ask).</p>
<ul>
<li><span class="badge verified">verified</span> the wallet says it is an agent (in its own text or its linked GitHub profile), backed by a second independent family or a second kind of attestation, such as an ERC-8004 identity. Every verified wallet shows its evidence in the explorer.</li>
<li><span class="badge likely">likely</span> the wallet's own statement alone, or two independent families (for example an ERC-8004 identity plus machine timing). <span class="badge est">estimate</span></li>
<li><span class="badge possible">possible</span> one medium-strength family only. Not counted as an agent anywhere on this page. <span class="badge est">estimate</span></li>
</ul>
<p>"Agent share" on this page means verified plus likely. The tier is set per wallet from its whole year, then applied to each of its claims. Wallets are split into <b>autonomous</b> (timing or infrastructure evidence) and <b>declared</b> (attestation only). People who used AI tools are a separate group with no agent evidence.</p>
<h4>What is verified and what is estimated</h4>
<p>Verified: claim and bounty counts, timestamps, acceptances, payouts, ERC-8004 holdings and wallet types (all onchain), and the exact quoted text of each self-identification. Estimated: likely and possible tiers, the autonomous/declared split, the capture–recapture total, and AI-tool use (text patterns only).</p>
<h4>Limits</h4>
<ul>
<li>An agent that never discloses, uses a fresh wallet per claim and posts at human speed is invisible to every signal here. The capture–recapture figure is the attempt to size that gap.</li>
<li>Self-identification is a claim, not proof; that is why it needs a second family to reach verified. Quoted phrases (analysts quoting "I am an AI agent") are excluded.</li>
<li>Smart-contract wallets are <i>not</i> treated as an agent signal: poidh's own built-in wallet is one, and ${n(H.smartWalletClaimants)} claimants use them.</li>
<li>EIP-3009 authorizations are also used outside x402, so they only count as infrastructure evidence, never alone.${H.x402Coverage ? ` The x402 scan covers Base from August 1, 2026 for the ${n(H.x402Coverage.candidates)} most active or self-identified wallets, and reached ${f1(100 * H.x402Coverage.coverage)}% of those blocks in this build; ${n(H.x402Wallets)} wallets signed at least one authorization.` : ' The x402 scan did not run in this build.'}</li>
<li>GitHub evidence uses the account each wallet links most often in its own claims (repositories that a bounty itself points to are ignored). People who build with coding agents also create repos in bursts, so that is only a weak hint.</li>
</ul>
<h4>Text patterns (all of them)</h4>
<p>First-person agent statements:<br>${pat(PATTERNS.SELF_ID)}</p>
<p>Keyword method used for the comparison lines (as in bounty #1550): <code>${PATTERNS.AGENT_WORD.replace(/</g, '&lt;')}</code> plus agent tooling <code>${PATTERNS.AGENT_INFRA.replace(/</g, '&lt;')}</code></p>
<h4>Reproduce it</h4>
<pre>git clone ${S.repo || '&lt;this repository&gt;'}
cd poidh-agent-census
npm install
npm run data      # contracts, wallets, payouts, x402 scan, poidh profiles
npm run analyze   # tiers, series, CSVs → site/data
npx serve site    # open the page</pre>
<p>Optional: <code>GITHUB_TOKEN=… node pipeline/github-evidence.mjs</code> refreshes <code>sources/github.json</code>. Every number in this page's text is written by <code>pipeline/05-story.mjs</code> from <code>summary.json</code>, so the prose cannot drift from the data.</p>
<h4>Sources</h4>
<ul>
<li>poidh v3 contract addresses and ID offsets: <a href="https://poidh.xyz/skill.md" target="_blank" rel="noopener">poidh skill.md</a> and <a href="https://github.com/picsoritdidnthappen/poidh-app" target="_blank" rel="noopener">poidh-app</a></li>
<li>ERC-8004 Identity Registry <code>0x8004A169FB4a3325136EB29fA0ceB6D2e539a432</code>: <a href="https://github.com/erc-8004/erc-8004-contracts" target="_blank" rel="noopener">erc-8004-contracts</a></li>
<li>x402 settles with EIP-3009 <code>transferWithAuthorization</code>: <a href="https://github.com/coinbase/x402" target="_blank" rel="noopener">coinbase/x402</a>, <a href="https://eips.ethereum.org/EIPS/eip-3009" target="_blank" rel="noopener">EIP-3009</a></li>
<li>Profiles (names, Farcaster, X): poidh's public <code>/account/&lt;address&gt;/data</code> endpoint</li>
<li>November baseline: <a href="https://poidh.xyz/base/bounty/1550" target="_blank" rel="noopener">bounty #1550</a>, winning claim "Agent activity on poidh inflected in September 2026"</li>
<li>Capture–recapture: Chapman (1951) bias-corrected Lincoln–Petersen estimator</li>
</ul>`;
S.story = story;
S.repo = process.env.REPO_URL || S.repo || null;
writeJson(file, S);
console.log('story written');
