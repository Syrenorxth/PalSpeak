// Bản nháp của buổi phỏng vấn đang dở, mỗi tài khoản một bản, chỉ nằm trên trình duyệt này.
// Không lưu nội dung CV/JD; tự hết hạn sau vài ngày.
import { storage } from './storage.js'

const VERSION = 1
const MAX_AGE = 3 * 86_400_000
const keyOf = (userId) => `palspeak:draft:${userId}`

export const isCvDraft = (draft) => Boolean(draft.setup.custom)
export const answeredCount = (draft) => draft.messages.filter((m) => m.role === 'candidate').length

export function saveDraft(userId, { setup, engine, messages, input, step, timeLeft }) {
  const custom = setup.custom ? { ...setup.custom, cvText: '', jdText: '' } : undefined
  return storage.set(keyOf(userId), { version: VERSION, savedAt: Date.now(), setup: { ...setup, custom }, engine, messages, input, step, timeLeft })
}

export function loadDraft(userId) {
  const d = storage.get(keyOf(userId), null)
  if (!d) return null
  const valid = d.version === VERSION && Date.now() - d.savedAt < MAX_AGE && d.setup && d.engine?.session && Array.isArray(d.messages)
  if (!valid) removeDraft(userId)
  return valid ? d : null
}

export function removeDraft(userId) {
  storage.remove(keyOf(userId))
}
