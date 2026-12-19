import { createPublicClient, http, fallback } from 'viem';
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const RAW = path.join(ROOT, 'data', 'raw');
fs.mkdirSync(RAW, { recursive: true });

export function client(chain) {
  return createPublicClient({
    transport: fallback(
      chain.rpcs.map((u) => http(u, { timeout: 30_000, retryCount: 2, retryDelay: 800, batch: { batchSize: 50, wait: 20 } })),
      { rank: false, retryCount: 2 }
    ),
    batch: { multicall: false },
  });
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function retry(fn, tries = 5, label = '') {
  let err;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) { err = e; await sleep(1000 * (i + 1)); }
  }
  throw new Error(`${label} failed after ${tries} tries: ${err?.shortMessage || err?.message}`);
}

export function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj, (k, v) => (typeof v === 'bigint' ? v.toString() : v)));
}
export function readJson(file, dflt) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return dflt; }
}

export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

export async function fetchJson(url, { tries = 4, timeout = 30000 } = {}) {
  let err;
  for (let i = 0; i < tries; i++) {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), timeout);
      const r = await fetch(url, { signal: ctl.signal, headers: { 'user-agent': 'poidh-agent-census/1.0 (+open-source research)' } });
      clearTimeout(t);
      if (r.status === 404) return null;
      if (r.status === 429 || r.status >= 500) throw new Error('HTTP ' + r.status);
      if (!r.ok) return null;
      return await r.json();
    } catch (e) { err = e; await sleep(1500 * (i + 1)); }
  }
  console.warn('fetchJson failed', url, err?.message);
  return undefined;
}
