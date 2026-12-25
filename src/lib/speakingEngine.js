// Buổi luyện nói tiếng Anh. Chế độ demo dùng kịch bản có sẵn và quy tắc (fluency.js), không cần mạng;
// chế độ AI hỏi máy chủ (functions/api/speaking). Phần đo tốc độ, từ đệm luôn tính tại trình duyệt.
import { FREE_STARTERS, turnsOf } from '../data/speaking.js'
import { postApi } from './aiClient.js'
import { analyzeSpeaking } from './fluency.js'
import { cleanList, cleanText } from './text.js'

export function openingOf(activity, item) {
  if (activity === 'roleplay') return item.partner[0]
  if (activity === 'free') return FREE_STARTERS[Math.floor(Math.random() * FREE_STARTERS.length)]
  return ''
}

const requestOf = ({ activity, item, level }, turns) => ({ activity, itemId: item.id, level, turns: turns.map(({ who, text }) => ({ who, text })) })

// Lời tiếp theo của người đối thoại: { text, done, mode }
export async function partnerReply(setup, turns, signal) {
  const { activity, item, mode } = setup
  if (mode !== 'ai') {
    const n = turns.filter((t) => t.who === 'me').length
    return { text: item.partner[n], done: n >= turnsOf(activity, item), mode: 'demo' }
  }
  const data = await postApi('speaking/reply', requestOf(setup, turns), signal)
  const text = cleanText(data.text)
  if (!text) throw new Error('Máy chủ AI trả về dữ liệu không đọc được.')
  return { text, done: data.done === true, mode: data.simulated === true ? 'simulated' : 'ai' }
}

// Nhận xét cả buổi: { result, evaluation }. evaluation là nguyên văn kết quả của máy chủ, cần khi lưu buổi luyện vào tài khoản.
// Nghe và nói lại luôn so sánh bằng quy tắc vì đã có câu gốc.
export async function evaluateSpeaking(setup, turns, signal) {
  const { activity, item, mode } = setup
  const local = analyzeSpeaking({ activity, item, turns })
  if (mode !== 'ai' || activity === 'shadowing') return { result: local }
  const data = await postApi('speaking/evaluate', requestOf(setup, turns), signal)
  const list = (v) => (Array.isArray(v) ? v : [])
  const result = {
    ...local,
    grammar: list(data.grammar).map((g) => ({ text: cleanText(g?.text), issue: cleanText(g?.issue), fix: cleanText(g?.fix) })).filter((g) => g.text && g.issue),
    vocabulary: { ...local.vocabulary, repeated: list(data.vocabulary).map((v) => ({ word: cleanText(v?.word), suggest: cleanText(v?.suggest) })).filter((v) => v.word && v.suggest) },
    strengths: cleanList(data.strengths, 3),
    improvements: cleanList(data.improvements, 3),
    sample: cleanText(data.sample),
    scoring: { ...local.scoring, engine: data.simulated === true ? 'simulated' : 'ai' }
  }
  return { result, evaluation: data }
}
