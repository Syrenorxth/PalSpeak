// Duyệt nhà trường. Lệnh chỉ in câu SQL để người vận hành xem lại rồi tự chạy bằng wrangler (xem docs/VAN-HANH.md).
//   node scripts/school.js add "Đại học ABC" phutrach@abc.edu.vn   > duyet.sql
//   node scripts/school.js remove phutrach@abc.edu.vn              > thu-hoi.sql
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'

const text = (v) => `'${v.replaceAll("'", "''")}'`

export function schoolSql(action, ...args) {
  const email = (args.at(-1) || '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Email không hợp lệ.')
  if (action === 'remove') return `DELETE FROM school_staff WHERE email = ${text(email)};`
  const name = (args[0] || '').trim()
  if (action !== 'add' || args.length !== 2 || !name) throw new Error('Cách dùng: node scripts/school.js add "<tên trường>" <email> | remove <email>')
  // Trường đã có thì thêm người phụ trách vào đúng trường đó.
  return [
    `INSERT INTO schools (id, name, created_at) SELECT ${text(randomUUID())}, ${text(name)}, ${Date.now()} WHERE NOT EXISTS (SELECT 1 FROM schools WHERE name = ${text(name)});`,
    `INSERT OR REPLACE INTO school_staff (email, school_id, created_at) SELECT ${text(email)}, id, ${Date.now()} FROM schools WHERE name = ${text(name)};`
  ].join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(schoolSql(...process.argv.slice(2)))
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}
