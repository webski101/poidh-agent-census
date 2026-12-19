// Vercel build: refresh data from chain, analyse, write site/data.
// If the live refresh fails, fall back to the committed snapshot in data/raw.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
const sh = (c) => execSync(c, { stdio: 'inherit' });
if (process.env.SKIP_REFRESH !== '1') {
  try { sh('node pipeline/run-all.mjs'); } catch (e) { console.warn('live refresh failed, using committed snapshot'); }
}
sh('node pipeline/04-analyze.mjs');
sh('node pipeline/05-story.mjs');
try { sh('node pipeline/og.mjs'); } catch { console.warn('og image skipped'); }
fs.mkdirSync('site/data/raw', { recursive: true });
fs.mkdirSync('site/vendor', { recursive: true });
fs.copyFileSync('node_modules/chart.js/dist/chart.umd.min.js', 'site/vendor/chart.umd.min.js');
for (const f of ['chain.json', 'wallets.json', 'offchain.json', 'x402.json', 'payouts.json']) {
  if (fs.existsSync('data/raw/' + f)) fs.copyFileSync('data/raw/' + f, 'site/data/raw/' + f);
}
// Source bundle, so the exact code behind this build is downloadable from the site itself.
const parts = ['pipeline', 'sources', 'site/index.html', 'site/app.js', 'site/style.css', 'package.json', 'vercel.json', 'README.md', 'LICENSE'].filter((p) => fs.existsSync(p));
try { sh(`tar czf /tmp/source.tar.gz ${parts.join(' ')} && cp /tmp/source.tar.gz site/source.tar.gz`); } catch { console.warn('source bundle skipped'); }
