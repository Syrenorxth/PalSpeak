// Đọc và kiểm tra dữ liệu buổi luyện nói. Tình huống, câu hỏi và vai đối thoại luôn lấy từ speaking.js ở máy chủ.
import { findItem, isLevel, turnsOf } from '../../src/data/speaking.js'
import { ApiError } from './errors.js'

const MAX_TEXT = 3000
const invalid = (what) => new ApiError(400, 'invalid', `Dữ liệu buổi luyện nói không hợp lệ (${what}).`)

// activities: những hoạt động mà API này nhận.
export function readSpeaking(input, activities) {
  if (!activities.includes(input.activity)) throw invalid('hoạt động')
  const { activity } = input
  const item = findItem(activity, input.itemId)
  if (!item) throw invalid('bài luyện')
  if (activity === 'free' && !isLevel(input.level)) throw invalid('trình độ')
  if (!Array.isArray(input.turns) || input.turns.length > 30) throw invalid('hội thoại')
  const turns = input.turns.map((t) => {
    if (!t || !['partner', 'me'].includes(t.who) || typeof t.text !== 'string') throw invalid('hội thoại')
    return { who: t.who, text: t.text.slice(0, MAX_TEXT) }
  })
  const said = turns.filter((t) => t.who === 'me')
  const max = turnsOf(activity, item)
  if (said.length > max || !said.some((t) => t.text.trim())) throw invalid('hội thoại')
  return { activity, item, level: item.level || input.level, turns, last: said.length === max }
}
