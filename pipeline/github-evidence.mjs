// Optional step (needs GitHub API access): profile every GitHub owner that claimants link
// in their own claim text. Writes sources/github.json, which is committed so the site
// rebuilds without a token. Run: GITHUB_TOKEN=... node pipeline/github-evidence.mjs
// (or with the GitHub CLI logged in: USE_GH_CLI=1 node pipeline/github-evidence.mjs)
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { readJson, writeJson, pool, RAW, ROOT, sleep } from './lib.mjs';

const GH_RE = /github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))(?:\/([A-Za-z0-9_.-]+))?/gi;
const SKIP = new Set(['picsoritdidnthappen', 'orgs', 'features', 'about', 'settings', 'login', 'sponsors', 'apps', 'marketplace', 'topics']);
const AGENT_RE = /\b(ai[- ]?agent|autonomous|agent|bot|clawd|openclaw)\b|agent$|bot$|-agent|agent-|-bot|bot-/i;

async function api(p) {
  if (process.env.USE_GH_CLI === '1') {
    try { return JSON.parse(execFileSync('gh', ['api', p], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch { return null; }
  }
  for (let i = 0; i < 4; i++) {
    const r = await fetch('https://api.github.com/' + p, { headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'user-agent': 'poidh-agent-census' } });
    if (r.status === 404) return null;
    if (r.ok) return r.json();
    await sleep(5000 * (i + 1));
  }
  return null;
}

const chain = readJson(path.join(RAW, 'chain.json'));
const owners = new Map();
for (const d of Object.values(chain.chains)) for (const c of d.claims) {
  for (const m of `${c.title}\n${c.description}`.matchAll(GH_RE)) {
    const o = m[1].toLowerCase(); if (SKIP.has(o)) continue;
    owners.set(o, (owners.get(o) || 0) + 1);
  }
}
const prev = readJson(path.join(ROOT, 'sources', 'github.json'), { owners: {} });
const out = { generatedAt: new Date().toISOString(), agentPattern: String(AGENT_RE), owners: {} };
const CLI = process.env.USE_GH_CLI === '1';
function burstOf(times) {
  times.sort((a, b) => a - b);
  let burst = times.length ? 1 : 0;
  for (let i = 0, j = 0; i < times.length; i++) { while (times[i] - times[j] > 3600) j++; burst = Math.max(burst, i - j + 1); }
  return burst;
}
await pool([...owners.keys()], CLI ? 1 : 4, async (o) => {
  if (prev.owners[o]?.checked && !prev.owners[o]?.missing) { out.owners[o] = prev.owners[o]; return; }
  let rec;
  if (!CLI) {
    // REST path (any token): full profile
    const u = await api(`users/${o}`);
    if (!u) { out.owners[o] = { checked: true, missing: true }; return; }
    const repos = (await api(`users/${o}/repos?per_page=100&sort=created&direction=desc`)) || [];
    const times = repos.map((r) => Date.parse(r.created_at) / 1000).filter((t) => t >= Date.UTC(2026, 0, 1) / 1000);
    const text = [u.login, u.name, u.bio, u.company].filter(Boolean).join(' | ');
    rec = { checked: true, type: u.type, name: u.name, bio: u.bio, createdAt: u.created_at, publicRepos: u.public_repos,
      agentDeclared: AGENT_RE.test(text), agentText: AGENT_RE.test(u.login) ? 'GitHub login' : AGENT_RE.test(text) ? 'GitHub bio mentions agent, bot or autonomous' : null, repos2026: times.length, repoBurst60: burstOf(times) };
  } else {
    // Search-API path (repository-scoped tokens): login, bio keyword hit, 2026 repo creation times
    const bio = await api(`search/users?q=${encodeURIComponent('user:' + o + ' agent OR bot OR autonomous in:bio')}`);
    await sleep(2100);
    const rp = await api(`search/repositories?q=${encodeURIComponent('user:' + o + ' created:>=2026-01-01')}&sort=updated&per_page=100`);
    await sleep(2100);
    if (!bio && !rp) { out.owners[o] = { checked: true, missing: true }; return; }
    const times = (rp?.items || []).map((r) => Date.parse(r.created_at) / 1000);
    const loginHit = AGENT_RE.test(o), bioHit = (bio?.total_count || 0) > 0;
    rec = { checked: true, type: null, name: null, bio: null, createdAt: null, publicRepos: rp?.total_count ?? null,
      agentDeclared: loginHit || bioHit, agentText: loginHit ? 'GitHub login' : bioHit ? 'GitHub bio mentions agent, bot or autonomous' : null,
      repos2026: rp?.total_count ?? times.length, repoBurst60: burstOf(times) };
  }
  out.owners[o] = { ...rec, linkedClaims: owners.get(o) };
  if (Object.keys(out.owners).length % 20 === 0) writeJson(path.join(ROOT, 'sources', 'github.json'), out);
});
// keep only accounts with evidence (unlisted accounts were checked and showed none)
const keep = Object.fromEntries(Object.entries(out.owners).filter(([, v]) => v.agentDeclared || (v.repoBurst60 || 0) >= 3)
  .map(([k, v]) => [k, { checked: true, agentDeclared: !!v.agentDeclared, agentText: v.agentText || null, repoBurst60: v.repoBurst60 || 0, repos2026: v.repos2026 ?? null, linkedClaims: v.linkedClaims || 0 }]));
writeJson(path.join(ROOT, 'sources', 'github.json'), { generatedAt: out.generatedAt, agentPattern: out.agentPattern, ownersChecked: Object.keys(out.owners).length, owners: keep });
console.log(`github owners: ${Object.keys(out.owners).length}, agent-declared: ${Object.values(out.owners).filter((x) => x.agentDeclared).length}`);
