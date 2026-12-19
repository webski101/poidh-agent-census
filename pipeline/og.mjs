// Renders site/og.png (1200x630) from site/data/summary.json. Run: npm run og
import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { ROOT, readJson } from './lib.mjs';

const S = readJson(path.join(ROOT, 'site', 'data', 'summary.json'));
const H = S.headline, ser = S.series;
const share = ser.claims.map((c, i) => (c ? (100 * (ser.verified[i] + ser.likely[i])) / c : 0));
const kw = ser.claims.map((c, i) => (c ? (100 * ser.kwAny[i]) / c : 0));
const max = Math.max(...share, ...kw, 10);
const X0 = 720, W = 430, Y0 = 470, HH = 260, bw = W / share.length;
const bars = share.map((v, i) => {
  const h = (HH * v) / max, x = X0 + i * bw + 4;
  return `<rect x="${x}" y="${Y0 - h}" width="${bw - 8}" height="${h}" rx="4" fill="${i === share.length - 1 ? '#257de0' : '#84b9f3'}"/>
  <text x="${x + (bw - 8) / 2}" y="${Y0 + 24}" font-size="16" fill="#8a8a8a" text-anchor="middle" font-family="DejaVu Sans">${S.months[i][0]}</text>`;
}).join('');
const line = kw.map((v, i) => `${X0 + i * bw + bw / 2},${Y0 - (HH * v) / max}`).join(' ');
const dec = H.shares.dec ? H.shares.dec.agent : share[share.length - 1];
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#131313"/>
<text x="64" y="92" font-size="24" fill="#84b9f3" font-family="DejaVu Sans" font-weight="700">poidh bounty #1619 · December update</text>
<text x="64" y="160" font-size="44" fill="#efefef" font-family="DejaVu Sans" font-weight="700">How active are</text>
<text x="64" y="212" font-size="44" fill="#efefef" font-family="DejaVu Sans" font-weight="700">AI agents on poidh?</text>
<text x="64" y="330" font-size="92" fill="#338ced" font-family="DejaVu Sans" font-weight="700">${dec.toFixed(1)}%</text>
<text x="64" y="372" font-size="21" fill="#cfcfcf" font-family="DejaVu Sans">of December claims came from agent wallets</text>
<text x="64" y="452" font-size="19" fill="#a8a8a8" font-family="DejaVu Sans">${H.totals.claims.toLocaleString('en-US')} claims · ${H.totals.bounties} bounties · 3 chains, read onchain</text>
<text x="64" y="486" font-size="19" fill="#a8a8a8" font-family="DejaVu Sans">${H.tiers.verified} verified + ${H.tiers.likely} likely agent wallets</text>
<text x="64" y="570" font-size="20" fill="#7c7c7c" font-family="DejaVu Sans">poidh.xyz/base/bounty/1619 · open source · evidence per wallet</text>
${bars}
<polyline points="${line}" fill="none" stroke="#e76624" stroke-width="3" stroke-dasharray="7 5"/>
<rect x="${X0}" y="${Y0 - HH - 50}" width="14" height="14" rx="3" fill="#84b9f3"/>
<text x="${X0 + 22}" y="${Y0 - HH - 38}" font-size="14" fill="#cfcfcf" font-family="DejaVu Sans">agent-wallet share</text>
<line x1="${X0 + 180}" y1="${Y0 - HH - 43}" x2="${X0 + 206}" y2="${Y0 - HH - 43}" stroke="#e76624" stroke-width="3" stroke-dasharray="7 5"/>
<text x="${X0 + 212}" y="${Y0 - HH - 38}" font-size="14" fill="#cfcfcf" font-family="DejaVu Sans">"agent" keyword share</text>
</svg>`;
const png = new Resvg(svg, { font: { fontFiles: [path.join(ROOT, 'node_modules', 'dejavu-fonts-ttf', 'ttf', 'DejaVuSans-Bold.ttf'), path.join(ROOT, 'node_modules', 'dejavu-fonts-ttf', 'ttf', 'DejaVuSans.ttf')], loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans' } }).render().asPng();
fs.writeFileSync(path.join(ROOT, 'site', 'og.png'), png);
console.log('wrote site/og.png', png.length, 'bytes');
