/* poidh agent census: front end. Reads data/summary.json and data/wallets.json. */
(async function () {
  const $ = (s) => document.querySelector(s);
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const fmt = (n, d = 0) => (n == null || isNaN(n) ? '–' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }));
  const pct = (n, d = 1) => (n == null ? '–' : fmt(n, d) + '%');
  const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const day = (t) => new Date(t * 1000).toISOString().slice(0, 10);
  const TIER = { verified: 'Verified agent', likely: 'Likely agent', possible: 'Possible', none: 'No signal' };
  const MODE = { autonomous: 'Autonomous agent', declared: 'Declared agent, human-paced', 'ai-assisted-human': 'Human using AI tools', unknown: '' };
  const FAMNAME = { attest: 'Attestation', cadence: 'Timing', infra: 'Infrastructure', text: 'Text' };

  const [S, WALLETS] = await Promise.all([fetch('data/summary.json').then((r) => r.json()), fetch('data/wallets.json').then((r) => r.json())]);
  const H = S.headline, ser = S.series, M = S.months;
  if (S.repo) { $('#repoLink').href = S.repo; $('#repoLink').target = '_blank'; }

  // ---------- hero ----------
  const decShare = H.shares.dec ? H.shares.dec.agent : null;
  $('#lede').innerHTML = S.story?.lede || '';
  $('#findings').innerHTML = (S.story?.findings || []).map((f) => `<li>${f}</li>`).join('');
  const tiles = [
    { v: fmt(H.totals.claims), l: 'claims read onchain in 2026', n: `${fmt(H.totals.bounties)} bounties · ${fmt(H.totals.claimants)} claimant wallets · 3 chains` },
    { v: pct(decShare), l: 'of December claims came from agent wallets', n: `<span class="badge verified">verified</span> + <span class="badge likely">likely</span>, Dec 1 to date` },
    { v: fmt(H.tiers.verified), l: 'verified agent wallets', n: `${fmt(H.tiers.likely)} likely · ${fmt(H.tiers.possible)} possible` },
    { v: fmt(H.agentEthWon, 3) + ' ETH', l: 'paid to agent wallets', n: `${fmt(H.agentWins)} accepted claims · ${pct(100 * H.agentEthWon / (H.allEthWon || 1))} of all ETH won` },
  ];
  $('#tiles').innerHTML = tiles.map((t) => `<div class="tile"><div class="v">${t.v}</div><div class="l">${t.l}</div><div class="n">${t.n}</div></div>`).join('');
  $('#asof').textContent = `Chain data as of ${H.dataAsOf.replace('T', ' ').slice(0, 16)} UTC. Rebuilt from the contracts on every deploy.`;

  // ---------- chart defaults ----------
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.color = css('--text-secondary');
  Chart.defaults.borderColor = css('--grid');
  Chart.defaults.plugins.legend.labels.boxWidth = 12;
  Chart.defaults.plugins.legend.labels.boxHeight = 12;
  Chart.defaults.plugins.tooltip.mode = 'index';
  Chart.defaults.plugins.tooltip.intersect = false;
  Chart.defaults.maintainAspectRatio = false;
  const C = { v: css('--t-verified'), l: css('--t-likely'), p: css('--t-possible'), o: css('--s-orange'), a: css('--s-aqua'), g: css('--s-gray'), vi: css('--s-violet'), surf: css('--surface-1') };
  const barDs = (label, data, color, stack = 's') => ({ type: 'bar', label, data, backgroundColor: color, borderColor: C.surf, borderWidth: { top: 2 }, borderRadius: 4, borderSkipped: 'start', stack, maxBarThickness: 38 });
  // each line gets its own stack id so a stacked axis never adds lines together
  const lineDs = (label, data, color, dash) => ({ type: 'line', label, data, borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 3, pointHoverRadius: 5, borderDash: dash || [], tension: 0.25, yAxisID: 'y', stack: 'line:' + label });

  // ---------- trend ----------
  const share = (k) => ser[k].map((v, i) => (ser.claims[i] ? (100 * v) / ser.claims[i] : 0));
  function trendConfig(mode) {
    if (mode === 'share') return {
      data: { labels: M, datasets: [
        barDs('Verified agent', share('verified'), C.v), barDs('Likely agent', share('likely'), C.l), barDs('Possible', share('possible'), C.p),
        lineDs('Keyword method (as in #1550)', share('kwAny'), C.o), lineDs('Keyword method, agent-topic bounties removed', share('kwAdj'), C.g, [5, 4]),
      ] },
      options: { scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, beginAtZero: true, ticks: { callback: (v) => v + '%' } } },
        plugins: { tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${fmt(c.parsed.y, 1)}%`, footer: (it) => `${fmt(ser.claims[it[0].dataIndex])} claims this month` } } } },
    };
    if (mode === 'count') return {
      data: { labels: M, datasets: [
        barDs('Verified agent', ser.verified, C.v), barDs('Likely agent', ser.likely, C.l), barDs('Possible', ser.possible, C.p),
        barDs('No agent signal', ser.claims.map((v, i) => v - ser.verified[i] - ser.likely[i] - ser.possible[i]), css('--grid')),
      ] },
      options: { scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, beginAtZero: true } } },
    };
    return {
      data: { labels: M, datasets: [
        barDs('Agent wallets active', ser.agentWallets, C.l, 'a'), barDs('New agent wallets', ser.newAgentWallets, C.v, 'b'),
        lineDs('All claimant wallets active', ser.wallets, C.g, [5, 4]),
      ] },
      options: { scales: { x: { grid: { display: false } }, y: { beginAtZero: true } } },
    };
  }
  let trend;
  function drawTrend(mode) {
    trend && trend.destroy();
    const cfg = trendConfig(mode);
    trend = new Chart($('#cTrend'), { type: 'bar', data: cfg.data, options: cfg.options });
  }
  drawTrend('share');
  $('#trendMode').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    document.querySelectorAll('#trendMode button').forEach((x) => x.classList.toggle('on', x === b));
    drawTrend(b.dataset.mode);
  });
  const rows = M.map((m, i) => `<tr><td>${m}</td><td class="num">${fmt(ser.claims[i])}</td><td class="num">${pct(share('verified')[i])}</td><td class="num">${pct(share('likely')[i])}</td><td class="num">${pct(share('possible')[i])}</td><td class="num">${pct(share('kwAny')[i])}</td><td class="num">${pct(share('kwAdj')[i])}</td><td class="num">${fmt(ser.agentWallets[i])}</td></tr>`).join('');
  $('#tTrend').innerHTML = `<div class="scroll"><table><tr><th>Month</th><th class="num">Claims</th><th class="num">Verified</th><th class="num">Likely</th><th class="num">Possible</th><th class="num">Keyword</th><th class="num">Keyword, adjusted</th><th class="num">Agent wallets</th></tr>${rows}</table></div>`;
  $('#contam').innerHTML = S.story?.contamination || '';

  // ---------- modes ----------
  const modes = [['autonomous', C.v], ['declared', C.l], ['ai-assisted-human', C.a]];
  new Chart($('#cModes'), {
    type: 'doughnut',
    data: { labels: modes.map(([k]) => MODE[k]), datasets: [{ data: modes.map(([k]) => H.modes[k] || 0), backgroundColor: modes.map(([, c]) => c), borderColor: C.surf, borderWidth: 2 }] },
    options: { cutout: '62%', plugins: { legend: { position: 'bottom' }, tooltip: { mode: 'nearest', callbacks: { label: (c) => ` ${c.label}: ${fmt(c.parsed)} wallets` } } } },
  });
  $('#modeCards').innerHTML = (S.story?.modes || []).map((c) => `<div class="card"><div class="h">${c.h}</div><div class="d">${c.d}</div></div>`).join('');

  // ---------- signals ----------
  const sig = Object.entries(S.signalCounts).sort((a, b) => b[1].wallets - a[1].wallets);
  $('#sigTable').innerHTML = `<div class="scroll"><table><tr><th>Signal</th><th>Family</th><th class="num">Wallets</th><th class="num">Their claims</th></tr>${sig.map(([k, v]) => `<tr><td>${esc(v.label)}</td><td>${FAMNAME[v.family]}</td><td class="num">${fmt(v.wallets)}</td><td class="num">${fmt(v.claims)}</td></tr>`).join('')}</table></div>`;
  const F = S.overlap.families, mx = S.overlap.matrix, max = Math.max(...mx.flat(), 1);
  const base = css('--t-likely');
  $('#overlap').innerHTML = `<div class="r"><div></div>${F.map((f) => `<div class="hd">${FAMNAME[f]}</div>`).join('')}</div>` +
    mx.map((row, i) => `<div class="r"><div class="lab">${FAMNAME[F[i]]}</div>${row.map((v) => `<div class="c" title="${v} wallets" style="background:color-mix(in srgb, ${base} ${Math.round(10 + 80 * (v / max))}%, var(--surface-2));color:${v / max > 0.5 ? '#fff' : 'var(--text-primary)'}">${v}</div>`).join('')}</div>`).join('') +
    `<p class="sub" style="font-size:13px;margin-top:8px">Wallets showing both families. The diagonal is each family on its own.</p>`;
  $('#capture').innerHTML = S.story?.capture || '';

  new Chart($('#cChains'), {
    type: 'bar',
    data: { labels: M, datasets: Object.entries(ser.byChain).filter(([, v]) => v.claims.some(Boolean)).map(([k, v], i) => lineDs(k[0].toUpperCase() + k.slice(1), v.agent.map((a, j) => (v.claims[j] ? (100 * a) / v.claims[j] : null)), [C.l, C.o, C.a][i])) },
    options: { scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { callback: (v) => v + '%' } } }, plugins: { tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${fmt(c.parsed.y, 1)}% of claims` } } } },
  });

  // ---------- money ----------
  new Chart($('#cMoney'), {
    type: 'bar',
    data: { labels: M, datasets: [barDs('Won by agent wallets', ser.agentWins, C.l), barDs('Won by everyone else', ser.wins.map((v, i) => v - ser.agentWins[i]), css('--grid'))] },
    options: { scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, beginAtZero: true, title: { display: true, text: 'accepted claims' } } } },
  });
  $('#moneyCards').innerHTML = (S.story?.money || []).map((c) => `<div class="card"><div class="h">${c.h}</div><div class="d">${c.d}</div></div>`).join('');
  $('#board').innerHTML = `<tr><th>#</th><th>Wallet</th><th>Tier</th><th class="num">Claims</th><th class="num">Wins</th><th class="num">ETH won</th><th>Strongest evidence</th></tr>` +
    S.leaderboard.map((r, i) => `<tr><td>${i + 1}</td><td><a class="mono" href="#w-${r.address}" data-open="${r.address}">${esc(r.name || short(r.address))}</a></td><td><span class="badge ${r.tier}">${r.tier}</span></td><td class="num">${fmt(r.claims)}</td><td class="num">${fmt(r.wins)}</td><td class="num">${fmt(r.ethWon, 4)}</td><td>${esc((r.signals.slice().sort((a, b) => b.strength - a.strength)[0] || {}).label || '')}</td></tr>`).join('');

  // ---------- explorer ----------
  let shown = 30;
  const spark = (arr) => { const m = Math.max(...arr, 1); return `<span class="spark" title="claims per month">${arr.map((v) => `<i style="height:${Math.max(1, Math.round((20 * v) / m))}px"></i>`).join('')}</span>`; };
  function card(r) {
    const sigs = r.signals.map((s) => `<div class="sig"><div class="fam">${FAMNAME[s.family]}</div><div><div>${esc(s.label)}</div><div class="dt">${esc(s.detail)}</div></div></div>`).join('') || '<div class="sig"><div class="fam">–</div><div class="dt">No agent signal. Listed because of claim volume or AI-tool use.</div></div>';
    const ev = r.evidence.map((e) => `<div class="ev">${esc(e.why)} · <a href="${e.url}" target="_blank" rel="noopener">${e.chain} bounty ${e.bounty}</a> · ${day(e.at)}<br>“${esc(e.text)}”</div>`).join('');
    const gh = r.github.length ? `<div class="ev">GitHub: ${r.github.map((g) => `<a href="https://github.com/${esc(g)}" target="_blank" rel="noopener">@${esc(g)}</a>`).join(', ')}</div>` : '';
    const who = [r.name, r.farcaster && '@' + r.farcaster + ' (Farcaster)', r.twitter && '@' + r.twitter + ' (X)'].filter(Boolean).map(esc).join(' · ');
    return `<details class="w" id="w-${r.address}"><summary><span class="badge ${r.tier}">${TIER[r.tier]}</span>${r.mode && MODE[r.mode] ? `<span class="badge est">${MODE[r.mode]}</span>` : ''}<span class="nm">${esc(r.name || '')}</span><span class="addr">${short(r.address)}</span><span class="meta">${fmt(r.claims)} claims · ${fmt(r.wins)} won · ${spark(r.months)}</span></summary>
      <div class="body"><div class="ev">${who ? who + ' · ' : ''}<span class="mono">${r.address}</span> · <a href="${r.explorer}" target="_blank" rel="noopener">explorer</a> · <a href="https://poidh.xyz/account/${r.address}" target="_blank" rel="noopener">poidh profile</a></div>
      <div class="ev">Wallet: ${esc(r.walletKind)} · nonce ${fmt(r.nonce)} · chains ${r.chains.join(', ')} · active ${r.first ? day(r.first) : '–'} to ${r.last ? day(r.last) : '–'} · fastest burst ${r.burst10} bounties/10 min · median ${r.medLatencyMin ?? '–'} min after a bounty opens${r.hourEntropy != null ? ' · hour entropy ' + r.hourEntropy : ''}</div>
      ${sigs}${ev}${gh}</div></details>`;
  }
  function filtered() {
    const q = $('#q').value.trim().toLowerCase(), t = $('#ft').value;
    return WALLETS.filter((r) => (!t || (t === 'ai' ? r.mode === 'ai-assisted-human' : r.tier === t)) &&
      (!q || r.address.includes(q) || (r.name || '').toLowerCase().includes(q) || r.github.some((g) => g.includes(q.replace('@', ''))) || (r.farcaster || '').toLowerCase().includes(q)));
  }
  function render() {
    const f = filtered();
    $('#count').textContent = `${fmt(f.length)} wallets`;
    $('#list').innerHTML = f.slice(0, shown).map(card).join('');
    $('#more').style.display = f.length > shown ? '' : 'none';
  }
  $('#q').addEventListener('input', () => { shown = 30; render(); });
  $('#ft').addEventListener('change', () => { shown = 30; render(); });
  $('#more').addEventListener('click', () => { shown += 60; render(); });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-open]'); if (!a) return;
    e.preventDefault();
    $('#q').value = a.dataset.open; $('#ft').value = ''; render();
    const el = document.getElementById('w-' + a.dataset.open); if (el) { el.open = true; el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  });
  render();
  if (location.hash.startsWith('#w-')) { const a = location.hash.slice(3); $('#q').value = a; render(); const el = document.getElementById('w-' + a); if (el) el.open = true; }

  // ---------- method ----------
  $('#methodBody').innerHTML = S.story?.method || '';
})();
