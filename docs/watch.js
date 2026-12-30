/* 國一段考複習 — 觀戰：進行中的對戰比數、使用統計 */
'use strict';
const WATCH_MS = 5000, WSTAT_MS = 60000;
const W = { run: 0, days: 7, prev: {} };
const wGet = path => fetch(STATS_URL + path, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
const wUnit = u => u === 'ALL' ? '共通練習' : u ? (u[0] === 'R' ? 'Review ' : 'Unit ') + u.slice(1) : '';
const W_MODE = { host: '連線對戰', local: '同機・面對面', stage: '同機・並排' };
function wAgo(ms) { const m = Math.floor(ms / 60000); return m < 1 ? '剛剛' : m < 60 ? m + ' 分鐘前' : m < 1440 ? Math.floor(m / 60) + ' 小時前' : Math.floor(m / 1440) + ' 天前'; }
const wName = (n, k) => `<span class="wn ${k}">${esc(n)}</span>`;
const wScore = (s, o, bump) => `<b class="ws ${s > o ? 'lead' : ''} ${bump ? 'bump' : ''}">${s}</b>`;
const wLine = (r, p) => `<div class="wvs">${wName(r.a, 'a')}${wScore(r.sa, r.sb, p && p[0] !== r.sa)}<span class="muted">:</span>${wScore(r.sb, r.sa, p && p[1] !== r.sb)}${wName(r.b, 'b')}</div>`;

function watchView() {
  const run = ++W.run;   // 離開或重進頁面時，舊的輪詢自動停止
  const here = () => run === W.run && /^#\/watch/.test(location.hash);
  W.prev = {};
  app.innerHTML = `<div class="crumb"><a href="#/">← 回首頁</a></div>
  <div class="sec" style="margin-top:14px"><h2>目前正在對戰</h2><small id="wst">載入中…</small></div>
  <div id="wlive"></div>
  <div class="sec"><h2>最近對戰</h2><small>各項目最近結束的五組</small></div>
  <div id="wrecent"><p class="muted">載入中…</p></div>
  <div class="sec"><h2>使用統計</h2><small>匿名統計，時間為台灣時間</small></div>
  <div class="seg2" style="justify-content:flex-start">${[[1, '今天'], [7, '最近 7 天'], [30, '最近 30 天']].map(([d, n]) => `<button data-d="${d}" aria-pressed="${d === W.days}" class="${d === W.days ? 'on' : ''}">${n}</button>`).join('')}</div>
  <div id="wstat"><p class="muted">載入中…</p></div>`;
  const loop = (fn, ms) => { const tick = async () => { if (!here()) return; if (!document.hidden) await fn(); if (here()) setTimeout(tick, ms); }; tick(); };
  const live = async () => {
    try { const d = await wGet('/live'); if (!here()) return; drawLive(d); drawRecent(d); $('#wst').textContent = '每 5 秒自動更新'; }
    catch (e) { if (here()) $('#wst').textContent = '暫時連不上，稍後自動重試'; }
  };
  const stat = async () => {
    const days = W.days;
    try { const d = await wGet('/stats?days=' + days); if (here() && days === W.days) drawStats(d); }
    catch (e) { if (here() && !$('#wstat .kpis')) $('#wstat').innerHTML = '<p class="muted">暫時讀不到統計，稍後自動重試。</p>'; }
  };
  app.querySelectorAll('.seg2 button').forEach(b => b.onclick = () => {
    W.days = +b.dataset.d;
    app.querySelectorAll('.seg2 button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    stat();
  });
  loop(live, WATCH_MS); loop(stat, WSTAT_MS);
}

function drawLive(d) {
  const by = {}, cnt = {}, seen = {}, W_GAMES = Object.keys(GAMES).filter(g => BATTLE_N[g]);
  d.rows.forEach(r => (by[r.g] = by[r.g] || []).push(r));
  d.live.forEach(x => { cnt[x.g] = x.c; });
  const row = r => {
    const key = r.g + r.t0 + r.a + r.b, p = W.prev[key];
    seen[key] = [r.sa, r.sb];
    return `<li>${wLine(r, p)}<div class="wmeta"><span>${esc(wUnit(r.u))}</span><span>${W_MODE[r.m] || ''}</span><span>第 ${Math.min(r.i + 1, r.n)} / ${r.n} 題</span><span>${wAgo(d.now - r.t0)}開始</span></div></li>`;
  };
  const on = W_GAMES.filter(g => by[g]), off = W_GAMES.filter(g => !by[g]);
  $('#wlive').innerHTML = (on.length ? `<div class="wgrid">${on.map(g => `<section class="card wcard"><h3>${GAMES[g].ic} ${esc(GAMES[g].name)}<small><i class="dot"></i>${cnt[g] || by[g].length} 組進行中</small></h3><ol>${by[g].map(row).join('')}</ol></section>`).join('')}</div>`
    : '<div class="card center"><p style="font-size:18px;margin:0">目前沒有人在對戰</p><p class="muted" style="margin:4px 0 0">有人開始 1 vs 1，比數就會出現在這裡。</p></div>')
    + (on.length && off.length ? `<p class="muted" style="font-size:13px;margin:4px 0 0">目前沒有對戰：${off.map(g => esc(GAMES[g].name)).join('、')}</p>` : '');
  W.prev = seen;
}

function drawRecent(d) {
  const by = {};
  (d.recent || []).forEach(r => { const l = by[r.g] = by[r.g] || []; if (l.length < 5) l.push(r); });
  const on = Object.keys(GAMES).filter(g => by[g]);
  const row = r => `<li>${wLine(r)}<div class="wmeta"><span>${esc(wUnit(r.u))}</span><span>${W_MODE[r.m] || ''}</span><span>${r.i < r.n ? `提前結束（${r.i} / ${r.n} 題）` : `共 ${r.n} 題`}</span><span>${wAgo(d.now - r.upd)}</span></div></li>`;
  $('#wrecent').innerHTML = on.length ? `<div class="wgrid">${on.map(g => `<section class="card wcard"><h3>${GAMES[g].ic} ${esc(GAMES[g].name)}</h3><ol>${by[g].map(row).join('')}</ol></section>`).join('')}</div>`
    : '<p class="muted">還沒有對戰成績。</p>';
}

function drawStats(d) {
  const t = d.total || {}, f = n => (n || 0).toLocaleString(), pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
  const kpi = [['造訪次數', f(t.visits)], ['使用裝置', f(t.devices)], ['完成練習', f((t.plays || 0) - (t.battles || 0))], ['完成對戰', f(t.battles)], ['作答題數', f(t.answered)], ['答對率', pct(t.correct, t.answered)]];
  const bars = (list, label) => { const mx = Math.max(1, ...list.map(x => x.v)); return `<div class="wbars" role="img" aria-label="${esc(label)}">${list.map(x => `<div title="${esc(x.t)}"><span>${list.length <= 7 && x.v ? x.v : ''}</span><i style="height:${x.v / mx * 100}%"></i></div>`).join('')}</div><div class="waxis">${list.map((x, i) => `<span>${list.length <= 7 || i % 6 === (list.length === 24 ? 0 : (list.length - 1) % 6) ? esc(x.l) : ''}</span>`).join('')}</div>`; };
  const dm = Object.fromEntries(d.daily.map(x => [x.day, x])), base = Date.parse(d.today), hm = Object.fromEntries(d.hours.map(x => [x.h, x.c]));
  const daily = Array.from({ length: d.days }, (_, i) => { const k = new Date(base - (d.days - 1 - i) * 86400e3).toISOString().slice(0, 10), x = dm[k] || {}, l = +k.slice(5, 7) + '/' + +k.slice(8); return { l, v: x.plays || 0, t: `${l}：完成 ${x.plays || 0} 場・造訪 ${x.visits || 0} 次・裝置 ${x.devices || 0}` }; });
  const hours = Array.from({ length: 24 }, (_, h) => ({ l: h + '時', v: hm[h] || 0, t: `${h} 時：${hm[h] || 0} 場` }));
  const gs = d.games.filter(x => GAMES[x.g] && x.plays).sort((a, b) => b.plays - a.plays), mg = Math.max(1, ...gs.map(x => x.plays));
  $('#wstat').innerHTML = `<div class="kpis">${kpi.map(k => `<div><b>${k[1]}</b><span>${k[0]}</span></div>`).join('')}</div>
    <div class="wgrid">
      ${d.days > 1 ? `<section class="card wcard"><h3>每日完成場次</h3>${bars(daily, '每日完成場次')}</section>` : ''}
      <section class="card wcard"><h3>練習時段</h3>${bars(hours, '各時段完成場次')}</section></div>
    <section class="card wcard"><h3>各項目使用次數</h3>${gs.length ? `<table class="wtab"><tr><th>項目</th><th>場次</th><th></th><th>其中對戰</th><th>答對率</th></tr>${gs.map(x => `<tr><td>${GAMES[x.g].ic} ${esc(GAMES[x.g].name)}</td><td>${f(x.plays)}</td><td class="wb"><i style="width:${x.plays / mg * 100}%"></i></td><td>${f(x.battles)}</td><td>${pct(x.correct, x.answered)}</td></tr>`).join('')}</table>` : '<p class="muted" style="margin:0">這段期間還沒有人完成練習。</p>'}</section>`;
}
