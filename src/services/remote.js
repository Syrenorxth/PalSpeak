// Tài khoản và tiến độ trên máy chủ (functions/api/me, sessions). Chỉ dùng khi bản build bật tài khoản;
// tài khoản demo vẫn nằm hoàn toàn trên trình duyệt.
import { callApi } from '../lib/aiClient.js'
import { loadProgress } from '../lib/progress.js'
import { listUsers } from './auth.js'
import { MIN_PASSWORD, cleanEmail, passwordKey } from '../lib/passwordKey.js'
import { newId, storage } from './storage.js'

/* global __ACCOUNTS__ */
export const ACCOUNTS = typeof __ACCOUNTS__ !== 'undefined' && __ACCOUNTS__

export const api = (path, method = 'GET', body) => callApi(path, body ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { method })
export const loginUrl = (next = '/login') => `/api/auth/google?next=${encodeURIComponent(next)}`

// ---------- Email và mật khẩu ----------
const checkPassword = (password) => { if (password.length < MIN_PASSWORD) throw new Error(`Mật khẩu cần ít nhất ${MIN_PASSWORD} ký tự.`) }
export async function register({ name, email, password, agree }) {
  if (!name.trim()) throw new Error('Vui lòng nhập họ tên.')
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error('Email chưa đúng định dạng.')
  checkPassword(password)
  return api('auth/register', 'POST', { name, email: cleanEmail(email), key: await passwordKey(email, password), terms: agree })
}
export async function login({ email, password }) {
  if (!email.trim() || !password) throw new Error('Vui lòng nhập email và mật khẩu.')
  return api('auth/login', 'POST', { email: cleanEmail(email), key: await passwordKey(email, password) })
}
export async function setPassword(email, password) {
  checkPassword(password)
  return api('auth/password', 'POST', { key: await passwordKey(email, password) })
}

// ---------- Chi tiết từng buổi ----------
// Lịch sử từ máy chủ chỉ có số liệu tóm tắt. Buổi vừa xong giữ sẵn ở đây để xem được ngay, kể cả khi chưa gửi xong.
const details = new Map()
export const rememberEntry = (entry) => details.set(entry.id, entry)
export const forgetEntries = () => details.clear()
export const knownEntry = (id) => details.get(id)
export async function fetchEntry(id) {
  if (!details.has(id)) details.set(id, (await api(`sessions/${encodeURIComponent(id)}`)).entry)
  return details.get(id)
}

// ---------- Hàng đợi gửi lên máy chủ ----------
// Mỗi thay đổi được ghi vào trình duyệt trước rồi mới gửi, nên mất mạng hoặc đóng trang không làm mất buổi luyện.
// Máy chủ nhận ra buổi đã lưu theo mã buổi, vì vậy gửi lại là an toàn.
const REQUESTS = {
  session: (e) => ['sessions', 'POST', e.body],
  lesson: (e) => ['me/progress', 'POST', { lesson: e.lesson }],
  started: () => ['me/progress', 'POST', { started: true }],
  survey: (e) => [`sessions/${encodeURIComponent(e.id)}`, 'PATCH', { survey: e.survey }],
  consent: (e) => ['me/consents', 'POST', { kind: e.kind, granted: e.granted }],
  reset: () => ['sessions', 'DELETE']
}
const RETRY = 15_000
const boxKey = (userId) => `palspeak:outbox:${userId}`
export const removeOutbox = (userId) => storage.remove(boxKey(userId))

// onProgress(tiến độ mới nhất), onDropped(lý do máy chủ từ chối), onLogin(): phiên đã hết hạn, onWaiting(): chưa gửi được.
export function createOutbox(userId, { onProgress, onDropped, onLogin, onWaiting }) {
  const key = boxKey(userId)
  let unsaved = [] // chỉ dùng khi trình duyệt không cho lưu
  let running = null
  let timer = null
  let closed = false
  const pending = () => [...storage.get(key, []), ...unsaved]
  const drop = (id) => {
    unsaved = unsaved.filter((e) => e.key !== id)
    const rest = storage.get(key, []).filter((e) => e.key !== id)
    if (rest.length) storage.set(key, rest)
    else storage.remove(key)
  }

  async function work() {
    let latest = null
    for (let e = pending()[0]; e && !closed; e = pending()[0]) {
      try {
        latest = (await api(...REQUESTS[e.type](e))).progress || latest
        drop(e.key)
      } catch (error) {
        if (error.status === 401) return onLogin()
        if (error.status >= 400 && error.status < 500 && error.status !== 429 && error.status !== 408) {
          drop(e.key)
          onDropped(error.message)
        } else {
          onWaiting()
          clearTimeout(timer)
          if (!closed) timer = setTimeout(flush, RETRY)
          return
        }
      }
    }
    if (latest && !closed) onProgress(latest)
  }
  const flush = () => (running ??= work().finally(() => { running = null }))

  return {
    push(event) {
      const e = { ...event, key: newId() }
      if (!storage.set(key, [...storage.get(key, []), e])) unsaved.push(e)
      // Đang gửi dở thì đợi xong rồi chạy lại, để không bỏ sót thay đổi vừa thêm.
      if (running) running.then(() => { if (!closed && pending().length) flush() })
      else flush()
    },
    flush,
    pending: () => pending().length,
    close() { closed = true; clearTimeout(timer) }
  }
}

// ---------- Nhập lịch sử cũ trên trình duyệt ----------
export function localHistories() {
  return listUsers().filter((u) => !u.demo && u.role === 'student').map((u) => {
    const p = loadProgress(u.id)
    const history = p.history.filter((h) => !h.sample && h.result?.answers)
    return { id: u.id, name: u.name, email: u.email, history, speaking: p.speaking.filter((h) => h.turns), lessons: Object.keys(p.lessons).map(Number) }
  }).filter((x) => x.history.length + x.speaking.length + x.lessons.length)
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const importId = (h) => (/^[a-z0-9-]{8,64}$/i.test(h.id) ? h.id : `old-${String(Date.parse(h.at) || 0)}`)

// Gửi lần lượt từng buổi. Trả về { progress, saved, skipped }; lỗi mạng thì dừng, chạy lại sẽ không bị trùng.
export async function importHistory(source, onStep = () => {}) {
  const items = [
    ...source.history.map((h) => ({ id: importId(h), at: h.at, imported: true, entry: { ...h, custom: undefined, survey: undefined } })),
    ...source.speaking.map((h) => ({
      id: importId(h), at: h.at, imported: true, kind: 'speaking', activity: h.activity, itemId: h.itemId, level: h.level, turns: h.turns,
      ...(['ai', 'simulated'].includes(h.result.scoring?.engine)
        ? { evaluation: { ...h.result, vocabulary: h.result.vocabulary?.repeated, simulated: h.result.scoring.engine === 'simulated' } }
        : {})
    }))
  ]
  let saved = 0
  let skipped = 0
  const send = async (...args) => {
    for (let i = 0; ; i++) {
      try {
        return await api(...args)
      } catch (e) {
        if (e.code !== 'rate' || i >= 5) throw e
        await wait(RETRY)
      }
    }
  }
  for (const item of items) {
    try {
      await send('sessions', 'POST', item)
      saved += 1
    } catch (e) {
      if (e.status !== 400 && e.status !== 413) throw e
      skipped += 1 // buổi quá cũ hoặc hỏng: bỏ qua, bản trên trình duyệt vẫn còn
    }
    onStep(saved + skipped, items.length)
  }
  for (const lesson of source.lessons) await send('me/progress', 'POST', { lesson })
  const { progress } = await send('me/progress', 'POST', { importDone: true })
  return { progress, saved, skipped }
}
