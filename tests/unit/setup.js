import { beforeEach, vi } from 'vitest'

// localStorage tối giản cho môi trường Node, làm mới trước mỗi bài kiểm thử.
beforeEach(() => {
  const data = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)) },
    removeItem: (k) => { data.delete(k) },
    clear: () => { data.clear() }
  })
})
