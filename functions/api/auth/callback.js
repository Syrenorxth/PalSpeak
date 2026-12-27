// GET /api/auth/callback: Google gọi về sau khi người dùng đồng ý. Tạo hoặc mở tài khoản, mở phiên, rồi về trang đang xem.
import { ApiError } from '../../_lib/errors.js'
import { googleIdentity } from '../../_lib/google.js'
import { PASSWORD_SUB } from '../../_lib/password.js'
import { account, openSession, readCookie, setCookie, simulatedLogin } from '../../_lib/users.js'

// Chỉ trên máy lập trình viên: đăng nhập thử bằng một tên bất kỳ, không gọi Google.
function pretend(code) {
  const name = code.replace(/[^a-z0-9.-]/gi, '').slice(0, 30) || 'sinhvien'
  return { sub: `simulated:${name}`, email: `${name}@simulated.local`, name: `${name} (thử nghiệm)` }
}

// Trên máy lập trình viên, tên bắt đầu bằng "truong" là nhà trường đã được duyệt.
async function pretendSchool(db, { email, name }) {
  const id = `simulated:${email}`
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO schools (id, name, created_at) VALUES (?1, ?2, ?3)').bind(id, name, Date.now()),
    db.prepare('INSERT OR IGNORE INTO school_staff (email, school_id, created_at) VALUES (?1, ?2, ?3)').bind(email, id, Date.now())
  ])
}

export const onRequestGet = account(async ({ env, db, request }) => {
  const query = new URL(request.url).searchParams
  const [state, nonce, page] = readCookie(request, env, 'ps_oauth').split('.')
  const back = (to, cookies = []) => {
    const headers = new Headers({ Location: to, 'Cache-Control': 'no-store' })
    for (const c of [setCookie(env, 'ps_oauth', '', 0), ...cookies]) headers.append('Set-Cookie', c)
    return new Response(null, { status: 302, headers })
  }
  try {
    if (!state || query.get('state') !== state) throw new ApiError(400, 'state', 'Phiên đăng nhập đã hết hạn.')
    if (!query.get('code')) return back('/#/login') // người dùng bấm hủy ở trang Google
    const who = simulatedLogin(env) ? pretend(query.get('code')) : await googleIdentity(env, request, query.get('code'), nonce)
    if (simulatedLogin(env) && who.email.startsWith('truong')) await pretendSchool(db, who)
    // Đã đăng ký bằng email này: Google chứng minh người này là chủ email nên nối vào tài khoản đó. Mật khẩu và phiên cũ bị bỏ,
    // và phải đồng ý điều khoản lại, vì người đăng ký trước có thể không phải chủ email. Muốn dùng lại mật khẩu thì đặt mới trong Hồ sơ & cài đặt.
    const old = await db.prepare('SELECT id FROM users WHERE google_sub = ?1 AND NOT EXISTS (SELECT 1 FROM users WHERE google_sub = ?2)').bind(PASSWORD_SUB + who.email, who.sub).first('id')
    if (old) {
      await db.batch([
        db.prepare('UPDATE users SET google_sub = ?2, terms_version = 0 WHERE id = ?1').bind(old, who.sub),
        db.prepare('DELETE FROM password_logins WHERE user_id = ?1').bind(old),
        db.prepare('DELETE FROM auth_sessions WHERE user_id = ?1').bind(old)
      ])
    }
    // sub không bao giờ đổi, còn email có thể đổi: nhận ra người dùng bằng sub và cập nhật email.
    const id = await db.prepare(
      `INSERT INTO users (id, google_sub, email, name, created_at) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email RETURNING id`
    ).bind(crypto.randomUUID(), who.sub, who.email, who.name, Date.now()).first('id')
    return back(`/#${decodeURIComponent(page || '/')}`, [await openSession(env, id)])
  } catch (e) {
    if (!(e instanceof ApiError)) throw e
    return back(`/#/login?error=${e.code}`)
  }
}, { guest: true })
