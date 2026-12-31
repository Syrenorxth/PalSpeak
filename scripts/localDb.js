// Cơ sở dữ liệu D1 giả lập trên máy, chạy bằng SQLite có sẵn trong Node (cần Node 22.16 trở lên, vì dùng StatementSync.columns()). Dùng cho phát triển và kiểm thử.
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const DIR = new URL('../migrations/', import.meta.url)
export const migrations = () => readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort()

// Giao diện D1 mà app dùng: prepare().bind().first()/all()/run() và batch() (tất cả cùng thành công hoặc cùng hủy).
export function d1(sqlite) {
  const statement = (sql, args = []) => {
    const all = () => { const s = sqlite.prepare(sql); return s.columns().length ? { results: s.all(...args), success: true, meta: {} } : { results: [], success: true, meta: s.run(...args) } }
    return {
      bind: (...a) => statement(sql, a),
      first: async (col) => { const row = sqlite.prepare(sql).get(...args); return row === undefined ? null : col ? row[col] : row },
      all: async () => all(),
      run: async () => all(),
      now: all
    }
  }
  return {
    prepare: (sql) => statement(sql),
    async batch(list) {
      sqlite.exec('BEGIN')
      try {
        const out = list.map((s) => s.now())
        sqlite.exec('COMMIT')
        return out
      } catch (e) {
        sqlite.exec('ROLLBACK')
        throw e
      }
    }
  }
}

export function openLocalDb(path = ':memory:') {
  const sqlite = new DatabaseSync(path)
  sqlite.exec('CREATE TABLE IF NOT EXISTS d1_migrations (name TEXT PRIMARY KEY)')
  for (const name of migrations()) {
    if (sqlite.prepare('SELECT 1 FROM d1_migrations WHERE name = ?').get(name)) continue
    sqlite.exec(readFileSync(new URL(name, DIR), 'utf8'))
    sqlite.prepare('INSERT INTO d1_migrations (name) VALUES (?)').run(name)
  }
  return { sqlite, DB: d1(sqlite) }
}
