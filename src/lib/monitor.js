// Báo lỗi giao diện về máy chủ: chỉ tên lỗi, vị trí trong file mã nguồn và tên trang.
// Không gửi thông điệp lỗi, vì thông điệp có thể chứa câu trả lời hoặc CV.
/* global __ERROR_REPORTS__ */
// Chỉ bật khi bản triển khai có máy chủ; bản demo không gửi gì đi đâu.
const REPORTING = typeof __ERROR_REPORTS__ !== 'undefined' && __ERROR_REPORTS__

const MAX = 5 // mỗi lần mở trang
let sent = 0
const seen = new Set()

export function describe(error, hash = '') {
  const place = /([\w.-]+\.(?:js|jsx|mjs)(?:\?[^:\s)]*)?:\d+:\d+)/.exec(error?.stack || '')?.[1].replace(/\?[^:]*/, '')
  return { name: error?.name || 'Error', place: place || '', page: hash.replace(/^#\//, '').split(/[/?]/)[0] || 'home' }
}

export function reportError(error) {
  if (!import.meta.env.PROD || !REPORTING) return
  const data = JSON.stringify(describe(error, window.location.hash))
  if (sent >= MAX || seen.has(data)) return
  sent += 1
  seen.add(data)
  fetch('/api/errors', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: data, keepalive: true }).catch(() => {})
}

export function watchErrors() {
  window.addEventListener('error', (e) => { if (e.error) reportError(e.error) })
  window.addEventListener('unhandledrejection', (e) => { if (e.reason instanceof Error && e.reason.name !== 'AbortError') reportError(e.reason) })
}
