// Gói hai "bộ máy" phỏng vấn (demo và AI) về cùng một giao diện, kèm lưu nháp và chuyển AI sang demo.
import { AI_SIMULATED } from './aiClient.js'
import { createMockSession, mockStart, mockReply, mockEvaluate } from './mockEngine.js'
import { createAiSession, aiStart, aiReply, aiEvaluate, packAiSession, recordOf, unpackAiSession, toDemoSession } from './aiEngine.js'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// index(): câu chính đang hỏi; bằng số câu chính khi đang ở lượt "Bạn có câu hỏi nào không?".
// record(): câu trả lời gốc (và kết quả AI) để máy chủ lưu và tự tính điểm.
// label(): 'demo', 'ai' hoặc 'simulated' (máy chủ dùng AI mô phỏng), dùng để ghi nhãn trên màn hình.
function demoEngine(s) {
  return {
    mode: 'demo',
    label: () => 'demo',
    plan: s.plan,
    index: () => (s.reverseAsked ? s.plan.length : s.index),
    start: async () => { await wait(500); return mockStart(s) },
    reply: async (text, timedOut, spoken) => { await wait(700); return mockReply(s, text, timedOut, spoken) },
    evaluate: async () => { await wait(900); return mockEvaluate(s) },
    record: () => recordOf({
      ...s,
      turns: [...s.answers, s.reverse ? [s.reverse] : []].flatMap((said, q) => said.map((a) => ({ who: 'candidate', q, ...a })))
    }),
    pack: () => {
      const { ctx: _ctx, ...session } = s
      return { mode: 'demo', session }
    }
  }
}

function aiEngine(s, signal) {
  return {
    mode: 'ai',
    label: () => ((s.simulated ?? AI_SIMULATED) ? 'simulated' : 'ai'),
    plan: s.plan,
    index: () => s.index,
    start: () => aiStart(s, signal),
    reply: (text, timedOut, spoken) => aiReply(s, text, timedOut, spoken, signal),
    evaluate: () => aiEvaluate(s, signal),
    record: () => recordOf(s),
    pack: () => ({ mode: 'ai', session: packAiSession(s) }),
    toDemo: () => demoEngine(toDemoSession(s))
  }
}

// saved: kết quả pack() trong bản nháp, để làm tiếp buổi đang dở.
export function createEngine(setup, { signal, saved } = {}) {
  if (saved) {
    return saved.mode === 'ai'
      ? aiEngine(unpackAiSession(setup, saved.session), signal)
      : demoEngine({ ...saved.session, ctx: setup })
  }
  return setup.mode === 'ai' ? aiEngine(createAiSession(setup), signal) : demoEngine(createMockSession(setup))
}
