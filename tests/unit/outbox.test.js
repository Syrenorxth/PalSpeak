// Hàng đợi gửi lên máy chủ: không mất buổi luyện khi mất mạng, hết phiên hoặc đóng trang.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createOutbox } from '../../src/services/remote.js'

const KEY = 'palspeak:outbox:u1'
const queued = () => JSON.parse(localStorage.getItem(KEY) || '[]')
let on
let answers
let calls
beforeEach(() => {
  vi.useFakeTimers()
  on = { onProgress: vi.fn(), onDropped: vi.fn(), onLogin: vi.fn(), onWaiting: vi.fn() }
  answers = []
  calls = []
  vi.stubGlobal('fetch', async (url, init) => {
    calls.push([init.method, url, init.body && JSON.parse(init.body)])
    const a = answers.shift()
    if (a instanceof Error) throw a
    return Response.json(a?.body ?? { progress: { n: calls.length } }, { status: a?.status ?? 200 })
  })
})
afterEach(() => vi.useRealTimers())
const settle = () => vi.advanceTimersByTimeAsync(0)

it('gửi lần lượt và chỉ báo tiến độ mới nhất khi đã gửi hết', async () => {
  const box = createOutbox('u1', on)
  box.push({ type: 'started' })
  box.push({ type: 'session', body: { id: 'a' } })
  await settle()
  expect(calls.map((c) => c[1])).toEqual(['/api/me/progress', '/api/sessions'])
  expect(on.onProgress).toHaveBeenLastCalledWith({ n: 2 })
  expect(queued()).toEqual([])
})

it('mất mạng: giữ trên trình duyệt, tự gửi lại, mở lại trang vẫn còn', async () => {
  answers = [new TypeError('offline'), { status: 503, body: { error: 'x' } }]
  const box = createOutbox('u1', on)
  box.push({ type: 'session', body: { id: 'a' } })
  await settle()
  expect(on.onWaiting).toHaveBeenCalled()
  expect(queued()).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(15_000)
  expect(queued()).toHaveLength(1)
  box.close()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(calls).toHaveLength(2)
  createOutbox('u1', on).flush()
  await settle()
  expect(queued()).toEqual([])
  expect(calls[2][2]).toEqual({ id: 'a' })
})

it('bị máy chủ từ chối thì bỏ riêng mục đó và nói lý do', async () => {
  answers = [{ status: 400, body: { error: 'hỏng' } }]
  const box = createOutbox('u1', on)
  box.push({ type: 'session', body: { id: 'a' } })
  box.push({ type: 'lesson', lesson: 1 })
  await settle()
  expect(on.onDropped).toHaveBeenCalledWith('hỏng')
  expect(calls[1][2]).toEqual({ lesson: 1 })
  expect(queued()).toEqual([])
})

it('hết phiên đăng nhập: giữ nguyên hàng đợi và mời đăng nhập lại', async () => {
  answers = [{ status: 401, body: { error: 'x', code: 'login' } }]
  createOutbox('u1', on).push({ type: 'session', body: { id: 'a' } })
  await settle()
  expect(on.onLogin).toHaveBeenCalledOnce()
  expect(queued()).toHaveLength(1)
})
