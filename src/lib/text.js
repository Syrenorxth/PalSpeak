// Các hàm xử lý chữ dùng chung cho chế độ demo, chế độ AI, quét CV/JD và máy chủ (không phụ thuộc trình duyệt).

export const countWords = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0)

export function splitSentences(text) {
  return text
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export const escapeRe = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Khớp nguyên từ hoặc cụm từ, kể cả chữ có dấu: "is" không khớp trong "this", "log" không khớp trong "blog".
const boundary = '[^\\p{L}\\p{N}]'
export const hasPhrase = (text, w) => new RegExp(`(^|${boundary})${escapeRe(w.trim())}(?=$|${boundary})`, 'iu').test(text)
export const hasAny = (text, list) => list.some((w) => hasPhrase(text, w))

export const tokensOf = (text) => text.normalize('NFC').toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{N}]+(?:'[\p{L}]+)?/gu) || []

// Gốc từ tiếng Anh ở mức đơn giản để "prioritise", "priority", "priorities" được coi là một. Chữ có dấu giữ nguyên.
export function stem(word) {
  let w = word
  while (/^[a-z]+$/.test(w) && w.length > 4) {
    const next = w
      .replace(/(ss|sh|ch|x)es$/, '$1')
      .replace(/(ations?|ments?|i[sz](?:e|es|ed|ing)|ing|ies|ied|ed|ly|s|e|y)$/, '')
    if (next === w || next.length < 3) break
    w = next
  }
  return w
}

// ---------- Đọc dữ liệu không tin cậy (AI trả về, trình duyệt gửi lên) ----------
export const cleanText = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
export const cleanList = (v, max = 6) => (Array.isArray(v) ? v : [v]).map(cleanText).filter(Boolean).slice(0, max)
