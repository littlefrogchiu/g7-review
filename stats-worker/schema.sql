-- 匿名使用事件
CREATE TABLE IF NOT EXISTS ev (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,      -- 毫秒時間戳
  day TEXT NOT NULL,        -- 台灣時間日期 YYYY-MM-DD
  t TEXT NOT NULL,          -- visit | play
  did TEXT,                 -- 瀏覽器隨機產生的匿名裝置代號
  u TEXT,                   -- 單元
  g TEXT,                   -- 遊戲
  m TEXT,                   -- 玩法
  n INTEGER,                -- 作答題數
  r INTEGER                 -- 答對題數
);
CREATE INDEX IF NOT EXISTS ev_day ON ev(day);

-- 對戰比數：進行中的，加上每個遊戲最近 20 組已結束的成績
CREATE TABLE IF NOT EXISTS mt (
  id TEXT PRIMARY KEY,
  st TEXT NOT NULL,         -- live | end
  t0 INTEGER NOT NULL,      -- 開始時間
  upd INTEGER NOT NULL,     -- 最後更新時間
  u TEXT, g TEXT NOT NULL, m TEXT,
  a TEXT, b TEXT,           -- 雙方暱稱（只留第一個字）
  sa INTEGER, sb INTEGER,   -- 雙方得分
  i INTEGER, n INTEGER      -- 已完成題數、總題數
);
CREATE INDEX IF NOT EXISTS mt_upd ON mt(upd);
