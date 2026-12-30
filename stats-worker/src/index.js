// 國一英語段考複習 — 觀戰與匿名使用統計（Cloudflare Worker + D1）
// POST /e      記錄一筆事件（造訪或完成一場練習），不收姓名、不存 IP
// POST /m      更新一場對戰的比數；暱稱只留第一個字
// GET  /live   進行中的對戰與最近結束的成績，各遊戲最新五組
// GET  /stats  使用統計（只有加總數字）

const ORIGINS = ['https://littlefrogchiu.github.io', 'http://localhost:8776', 'http://127.0.0.1:8776'];
const UNITS = ['U1', 'U2', 'R1', 'U3', 'U4', 'R2', 'U5', 'U6', 'R3', 'ALL', 'BOOK'];
const BATTLE = ['vocab', 'grammar', 'fix', 'news', 'order', 'pron', 'plural', 'ing', 'live'];
const GAMES = [...BATTLE, 'passage', 'book'];
const MODES = ['solo', 'host', 'guest', 'local', 'stage'];
const DEFAULT_NAMES = ['藍方', '橘方', '左方', '右方', '玩家', '對手'];
const STALE = 90e3;       // 這麼久沒更新就當作已離開（每題最多約 40 秒）
const KEEP_DONE = 20;     // 每個遊戲只保留最近這麼多組已結束的成績
const STATS_TTL = 30e3;

const cors = origin => ({
  'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Vary': 'Origin'
});
const json = (data, origin) => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors(origin) } });
const done = origin => new Response(null, { status: 204, headers: cors(origin) });
const bad = () => new Response('bad', { status: 400 });
const pick = (v, list) => list.includes(v) ? v : null;
const int = (v, max) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0; };
const twDay = ms => new Date(ms + 8 * 3600e3).toISOString().slice(0, 10);   // 台灣時間的日期
const mask = s => {
  s = typeof s === 'string' ? s.trim() : '';
  if (DEFAULT_NAMES.includes(s)) return s;
  const c = [...s][0] || '';
  return (/[\p{L}\p{N}]/u.test(c) ? c : '') + '○○';
};
const statsCache = new Map();

async function stats(env, days) {
  const hit = statsCache.get(days);
  if (hit && Date.now() - hit.at < STATS_TTL) return hit.data;
  const since = twDay(Date.now() - (days - 1) * 86400e3);
  const q = sql => env.DB.prepare(sql).bind(since).all().then(r => r.results);
  // 連線對戰雙方各回報一次：場次只算房主那一筆，題數兩邊都算
  const plays = `SUM(t='play' AND m<>'guest') plays, SUM(t='play' AND m IN ('host','local','stage')) battles`;
  const [total, daily, games, hours] = await Promise.all([
    q(`SELECT SUM(t='visit') visits, COUNT(DISTINCT did) devices, ${plays}, SUM(n) answered, SUM(r) correct FROM ev WHERE day >= ?`),
    q(`SELECT day, SUM(t='visit') visits, COUNT(DISTINCT did) devices, ${plays} FROM ev WHERE day >= ? GROUP BY day ORDER BY day`),
    q(`SELECT g, ${plays}, SUM(n) answered, SUM(r) correct FROM ev WHERE day >= ? AND t='play' GROUP BY g`),
    q(`SELECT CAST((ts / 3600000 + 8) % 24 AS INTEGER) h, COUNT(*) c FROM ev WHERE day >= ? AND t='play' AND m<>'guest' GROUP BY h`)
  ]);
  const data = { days, today: twDay(Date.now()), total: total[0], daily, games, hours };
  statsCache.set(days, { at: Date.now(), data });
  return data;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get('Origin') || '', now = Date.now();
    if (req.method === 'OPTIONS') return done(origin);

    if (req.method === 'POST') {
      if (!ORIGINS.includes(origin)) return new Response('forbidden', { status: 403 });
      let d;
      try { d = JSON.parse((await req.text()).slice(0, 2000)); } catch (e) { return bad(); }
      if (!d || typeof d !== 'object') return bad();

      if (url.pathname === '/e') {
        const t = pick(d.t, ['visit', 'play']);
        if (!t || (t === 'play' && !(pick(d.g, GAMES) && pick(d.m, MODES)))) return bad();
        const did = typeof d.did === 'string' && /^[a-z0-9]{8,24}$/.test(d.did) ? d.did : null;
        const n = int(d.n, 500);
        await env.DB.prepare('INSERT INTO ev (ts, day, t, did, u, g, m, n, r) VALUES (?,?,?,?,?,?,?,?,?)')
          .bind(now, twDay(now), t, did, pick(d.u, UNITS), pick(d.g, GAMES), pick(d.m, MODES), n, int(d.r, n)).run();
        return done(origin);
      }

      if (url.pathname === '/m') {
        if (typeof d.id !== 'string' || !/^[a-z0-9]{12,32}$/.test(d.id)) return bad();
        if (d.st === 'drop') { await env.DB.prepare('DELETE FROM mt WHERE id = ?').bind(d.id).run(); return done(origin); }
        const st = pick(d.st, ['live', 'end']), g = pick(d.g, BATTLE), n = int(d.n, 100);
        if (!st || !g || !n) return bad();
        // 回報可能不照順序抵達：已結束或題號較舊的更新一律忽略
        const up = env.DB.prepare(`INSERT INTO mt (id, st, t0, upd, u, g, m, a, b, sa, sb, i, n) VALUES (?1,?2,?3,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)
          ON CONFLICT(id) DO UPDATE SET st=excluded.st, upd=excluded.upd, sa=excluded.sa, sb=excluded.sb, i=excluded.i
          WHERE mt.st='live' AND excluded.i >= mt.i`)
          .bind(d.id, st, now, pick(d.u, UNITS), g, pick(d.m, MODES), mask(d.a), mask(d.b), int(d.sa, 99999), int(d.sb, 99999), int(d.i, n), n);
        await env.DB.batch(st === 'end' ? [up,
          env.DB.prepare(`DELETE FROM mt WHERE st='live' AND upd < ?`).bind(now - 3600e3),
          env.DB.prepare(`DELETE FROM mt WHERE st='end' AND g = ?1 AND id NOT IN (SELECT id FROM mt WHERE st='end' AND g = ?1 ORDER BY upd DESC LIMIT ?2)`).bind(g, KEEP_DONE)] : [up]);
        return done(origin);
      }
    }

    if (req.method === 'GET' && url.pathname === '/live') {
      const [rows, cnt, recent] = await env.DB.batch([
        env.DB.prepare(`SELECT t0, u, g, m, a, b, sa, sb, i, n FROM (
            SELECT *, ROW_NUMBER() OVER (PARTITION BY g ORDER BY t0 DESC) rn FROM mt WHERE st='live' AND upd > ?
          ) WHERE rn <= 5 ORDER BY t0 DESC`).bind(now - STALE),
        env.DB.prepare(`SELECT g, COUNT(*) c FROM mt WHERE st='live' AND upd > ? GROUP BY g`).bind(now - STALE),
        env.DB.prepare(`SELECT upd, u, g, m, a, b, sa, sb, i, n FROM (
            SELECT *, ROW_NUMBER() OVER (PARTITION BY g ORDER BY upd DESC) rn FROM mt WHERE st='end' AND i > 0
          ) WHERE rn <= 5 ORDER BY upd DESC`)
      ]);
      return json({ now, rows: rows.results, live: cnt.results, recent: recent.results }, origin);
    }
    if (req.method === 'GET' && url.pathname === '/stats') {
      return json(await stats(env, pick(Number(url.searchParams.get('days')), [1, 7, 30]) || 7), origin);
    }
    return new Response('not found', { status: 404, headers: cors(origin) });
  }
};
