import { describe, expect, it } from 'vitest'
import { buildPlan, createMockSession, mockEvaluate, mockReply, mockStart } from '../../src/lib/mockEngine.js'
import { analyzeSentences } from '../../src/lib/scoring.js'
import { splitSentences } from '../../src/lib/text.js'

const ctx = { companyId: 'pixelstart', careerId: 'it', topicId: 1, personaId: 'hr', language: 'en', position: 'Intern' }
const GOOD = 'In my final year I was responsible for the backend of a shop project. My goal was a stable API. First I designed the database, then I built 12 endpoints. Finally, the result was a page load reduced by 40%.'

function finish(session, text = GOOD) {
  let done = false
  let turns = 0
  while (!done && turns++ < 30) done = mockReply(session, text, false).done
  return { done, turns }
}

describe('phỏng vấn ở chế độ demo', () => {
  it('lập trình tự câu hỏi theo chủ đề', () => {
    expect(buildPlan(1, 'it').map((q) => q.id)).toEqual(['b1', expect.stringMatching(/^b[234]$/), 'b5'])
    expect(buildPlan(2, 'finance')).toHaveLength(3)
    expect(buildPlan(3, 'sales').at(-1).kind).toBe('situation')
  })

  it('mở đầu bằng lời chào rồi câu hỏi đầu tiên', () => {
    const session = createMockSession(ctx)
    const messages = mockStart(session)
    expect(messages.map((m) => m.kind)).toEqual(['intro', 'question'])
    expect(messages[1]).toMatchObject({ text: session.plan[0].en, ask: true })
  })

  it('hỏi đào sâu đúng một lần khi câu trả lời quá ngắn', () => {
    const session = createMockSession(ctx)
    mockStart(session)
    expect(mockReply(session, 'I like coding.', false).messages[0].kind).toBe('followup')
    expect(mockReply(session, 'Still short.', false).messages.at(-1).kind).toBe('question')
    expect(session.index).toBe(1)
  })

  it('kết thúc bằng lượt hỏi lại nhà tuyển dụng và không tính lượt đó vào điểm', () => {
    const session = createMockSession(ctx)
    mockStart(session)
    expect(finish(session)).toEqual({ done: true, turns: 4 })
    const result = mockEvaluate(session)
    expect(session.reverse.text).toBe(GOOD)
    expect(result.answers).toHaveLength(3)
    expect(result.mode).toBe('demo')
    for (const a of result.answers) {
      for (const k of ['relevance', 'clarity', 'structure']) {
        expect(a[k]).toBeGreaterThanOrEqual(1)
        expect(a[k]).toBeLessThanOrEqual(10)
      }
      expect(a.model).toBeTruthy()
    }
    const { relevance, clarity, structure, avg } = result.overall
    expect(avg).toBeCloseTo((relevance + clarity + structure) / 3)
  })

  it('câu trả lời đầy đủ được điểm cao hơn câu sơ sài', () => {
    const run = (text) => {
      const session = createMockSession(ctx)
      mockStart(session)
      finish(session, text)
      return mockEvaluate(session).overall.avg
    }
    expect(run(GOOD)).toBeGreaterThan(run('I do not know.'))
  })
})

describe('chỉ lỗi từng câu', () => {
  it('tách câu', () => {
    expect(splitSentences('One. Two! Three?\nFour')).toEqual(['One.', 'Two!', 'Three?', 'Four'])
  })

  it('bắt từ đệm và gợi ý câu đã bỏ từ đệm', () => {
    const [issue] = analyzeSentences({ kind: 'behavior' }, 'I built the API. Um, it was basically finished in 3 weeks.', 'en')
    expect(issue.index).toBe(1)
    expect(issue.issue).toContain('từ đệm')
    expect(issue.fix).not.toMatch(/\bum\b|basically/i)
  })
})

it('im lặng cả buổi thì mọi tiêu chí ở mức tối thiểu và không có lời khen', () => {
  const session = createMockSession({ companyId: 'pixelstart', careerId: 'it', topicId: 1, personaId: 'hr', language: 'vi', position: 'Intern' })
  mockStart(session)
  while (!mockReply(session, '', true).done);
  const { answers, overall } = mockEvaluate(session)
  expect(overall.avg).toBe(1)
  expect(answers.every((a) => !a.strengths.length && a.timedOut)).toBe(true)
})
