import Database from 'better-sqlite3';

export interface RunRow {
  id: number;
  url: string;
  label: string | null;
  created_at: string; // ISO-8601 UTC
  lcp: number | null;
  cls: number | null;
  inp: number | null;
  perf_score: number | null;
}

export type NewRun = Omit<RunRow, 'id' | 'created_at'>;

export function openDb(path: string): Database.Database {
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS runs (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      url        TEXT NOT NULL,
      label      TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      lcp        REAL,
      cls        REAL,
      inp        REAL,
      perf_score INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_runs_url_time ON runs(url, created_at);
    CREATE INDEX IF NOT EXISTS idx_runs_label ON runs(label);
  `);
  return db;
}

export function insertRun(db: Database.Database, run: NewRun): RunRow {
  return db
    .prepare(
      `INSERT INTO runs (url, label, lcp, cls, inp, perf_score)
       VALUES (@url, @label, @lcp, @cls, @inp, @perf_score)
       RETURNING *`,
    )
    .get(run) as RunRow;
}

export function listRuns(db: Database.Database, url?: string): RunRow[] {
  const sql = url
    ? 'SELECT * FROM runs WHERE url = ? ORDER BY created_at'
    : 'SELECT * FROM runs ORDER BY created_at';
  return (url ? db.prepare(sql).all(url) : db.prepare(sql).all()) as RunRow[];
}

export function latestRunForLabel(
  db: Database.Database,
  label: string,
  url?: string,
): RunRow | undefined {
  const sql = url
    ? 'SELECT * FROM runs WHERE label = ? AND url = ? ORDER BY created_at DESC, id DESC LIMIT 1'
    : 'SELECT * FROM runs WHERE label = ? ORDER BY created_at DESC, id DESC LIMIT 1';
  return (url ? db.prepare(sql).get(label, url) : db.prepare(sql).get(label)) as
    | RunRow
    | undefined;
}
