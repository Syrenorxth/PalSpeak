import { describe, expect, it, vi } from 'vitest'
import { aiEvaluate, aiReply, aiStart, chat, cleanEvaluation, createAiSession, packAiSession, parseJson, setAccessCode, unpackAiSession } from '../../src/lib/aiEngine.js'
import { createEngine } from '../../src/lib/interviewEngine.js'
import { pointsForResult } from '../../src/lib/progress.js'

// Nhà cung cấp AI luôn được giả lập, không gọi mạng thật.
const ctx = { companyId: 'pixelstart', careerId: 'it', topicId: 1, personaId: 'hr', language: 'en', position: 'Intern', mode: 'ai' }
const reply = (content) => Response.json({ choices: [{ message: { content } }] })
const row = (over = {}) => ({ question: 'Q', answer: 'I built it.', relevance: 6, clarity: 6, structure: 6, strengths: ['ok'], improvements: [], sentences: [], ...over })

function stubAi(...queue) {
  const mock = vi.fn(async () => {
    const next = queue.length > 1 ? queue.shift() : queue[0]
    if (next instanceof Error) throw next
    return typeof next === 'string' ? reply(next) : next.clone()
  })
  vi.stubGlobal('fetch', mock)
  return mock
}

const longPlan = (n) => Array.from({ length: n }, (_, i) => ({ kind: 'behavior', stage: `B${i}`, vi: `Câu số ${i} nói về alpha${i} beta${i}`, en: `Topic alpha${i} beta${i} gamma${i}`, kw: ['x'], outline: '' }))
const customCtx = (n) => ({
  ...ctx,
  custom: { role: 'Dev', company: 'ABC', level: 'Intern', careerId: 'it', jdSummary: 'jd', cvSummary: 'cv', jdText: 'JD_FULL', cvText: 'CV_FULL', plan: longPlan(n) }
})

describe('người phỏng vấn AI', () => {
  it('đi hết một buổi ngắn và chấm điểm', async () => {
    const evaluation = { answers: [row({ answer: 'I built an app. It works.', relevance: 8, clarity: 12, sentences: [{ text: 'It works.', issue: 'mơ hồ', fix: 'x' }] })], summary: 'Tốt' }
    const mock = stubAi('Hello, Q1?', '[HỎI LẠI] Any questions?', 'Bye. [KẾT THÚC]', '```json\n' + JSON.stringify(evaluation) + '\n```')
    const session = createAiSession(ctx)
    expect((await aiStart(session))[0]).toMatchObject({ kind: 'question', text: 'Hello, Q1?', ask: true })
    expect((await aiReply(session, 'I built an app. It works.', false)).messages[0]).toMatchObject({ kind: 'reverse', text: 'Any questions?' })
    expect(await aiReply(session, 'What is the team size?', false)).toMatchObject({ done: true, messages: [{ kind: 'closing', text: 'Bye.' }] })

    const result = await aiEvaluate(session)
    expect(result).toMatchObject({ mode: 'ai', summary: 'Tốt', reverse: { text: 'What is the team size?' } })
    expect(result.answers[0]).toMatchObject({ relevance: 8, clarity: 10, structure: 6, sentenceIssues: [{ index: 1 }] })
    expect(JSON.parse(mock.mock.lastCall[1].body).messages[0].content).not.toContain('What is the team size?')
  })

  it('8 câu hỏi, câu nào cũng đào sâu, vẫn hỏi đủ và có câu hỏi cuối buổi', async () => {
    const n = 8
    const script = []
    for (let i = 1; i <= n; i++) script.push(`[CÂU ${i}] Main ${i}?`, `Follow ${i}?`)
    script.push('[HỎI LẠI] Any questions?', 'Bye [KẾT THÚC]')
    stubAi(...script)
    const session = createAiSession(customCtx(n))
    const seen = [(await aiStart(session))[0].text]
    let res
    do {
      res = await aiReply(session, `answer ${seen.length}`, false)
      seen.push(res.messages[0].text)
    } while (!res.done)
    expect(seen).toHaveLength(2 * n + 2)
    expect(seen).toContain('Main 8?')
    expect(seen.join()).not.toContain('[')
    expect(session.answers.map((a) => a.length)).toEqual(Array(n).fill(2))
  })

  it('AI hỏi mãi không dừng thì app tự hỏi câu cuối và kết thúc', async () => {
    const mock = stubAi('More?')
    const session = createAiSession(ctx)
    await aiStart(session)
    let res
    let turns = 0
    do { res = await aiReply(session, 'x', false); turns++ } while (res.messages[0].kind !== 'reverse' && turns < 50)
    expect(turns).toBeLessThan(15)
    const calls = mock.mock.calls.length
    expect(await aiReply(session, 'q?', false)).toMatchObject({ done: true, messages: [{ kind: 'closing' }] })
    expect(mock.mock.calls.length).toBe(calls)
  })

  it('AI kết thúc sớm mà quên mời hỏi lại thì app bổ sung', async () => {
    stubAi('Q1?', 'Bye [KẾT THÚC]')
    const session = createAiSession(ctx)
    await aiStart(session)
    expect(await aiReply(session, 'x', false)).toMatchObject({ done: false, messages: [{ kind: 'reverse', ask: true }] })
  })

  it('AI quên đánh số câu thì đoán theo nội dung', async () => {
    stubAi('Hi', 'Now, topic alpha1 beta1 gamma1?')
    const session = createAiSession(customCtx(3))
    await aiStart(session)
    await aiReply(session, 'a', false)
    expect(session.index).toBe(1)
  })
})

describe('AI lỗi giữa buổi', () => {
  it('gọi lại sau lỗi không mất và không nhân đôi câu trả lời', async () => {
    const mock = stubAi('Q1?', new Response('x', { status: 502 }), new TypeError('offline'), '[CÂU 2] Q2?')
    const session = createAiSession(ctx)
    await aiStart(session)
    const before = JSON.stringify(session)
    await expect(aiReply(session, 'mine', false)).rejects.toThrow('502')
    await expect(aiReply(session, 'mine', false)).rejects.toThrow('Không kết nối')
    expect(JSON.stringify(session)).toBe(before)
    await aiReply(session, 'mine', false)
    expect(session.answers[0]).toEqual([{ text: 'mine', timedOut: false, spoken: false }])
    expect(JSON.parse(mock.mock.lastCall[1].body).messages.filter((m) => m.content === 'mine')).toHaveLength(1)
  })

  it('chuyển sang demo giữ câu hỏi, câu đã trả lời và làm tiếp đến khi có điểm', async () => {
    stubAi('Q1?', '[CÂU 2] Q2?', new Response('x', { status: 500 }))
    const engine = createEngine(ctx)
    await engine.start()
    await engine.reply('first answer', false, false)
    await expect(engine.reply('second answer', false, false)).rejects.toThrow()
    const demo = engine.toDemo()
    let res = await demo.reply('second answer', false, false)
    for (let i = 0; !res.done && i < 20; i++) res = await demo.reply('I built it, for example a shop, and the result was 20% faster.', false, false)
    const result = await demo.evaluate()
    expect(result.mode).toBe('demo')
    expect(result.answers).toHaveLength(engine.plan.length)
    expect(result.answers[0].answer).toContain('first answer')
    expect(result.answers[1].answer).toContain('second answer')
  }, 30_000)

  it('hủy yêu cầu khi thoát', async () => {
    vi.stubGlobal('fetch', vi.fn((_u, { signal }) => new Promise((_r, reject) => signal.addEventListener('abort', () => reject(signal.reason)))))
    const controller = new AbortController()
    const pending = chat([], 0.7, controller.signal)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('máy chủ treo thì báo quá lâu', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn((_u, { signal }) => new Promise((_r, reject) => signal.addEventListener('abort', () => reject(signal.reason)))))
    const check = expect(chat([])).rejects.toThrow('quá lâu')
    await vi.advanceTimersByTimeAsync(80_000)
    await check
    vi.useRealTimers()
  })

  it('báo đúng lý do của máy chủ và gửi mã truy cập', async () => {
    setAccessCode(' mã-lớp ')
    const mock = stubAi(Response.json({ error: 'Cần mã', code: 'access' }, { status: 401 }))
    await expect(chat([])).rejects.toMatchObject({ message: 'Cần mã', code: 'access', status: 401 })
    expect(decodeURIComponent(mock.mock.lastCall[1].headers['X-Access-Code'])).toBe('mã-lớp')
  })
})

describe('kết quả chấm sai định dạng', () => {
  const session = () => {
    const s = createAiSession(ctx)
    s.answers[0].push({ text: 'I built it.', timedOut: true, spoken: false })
    return s
  }

  it('từ chối bằng lỗi rõ ràng để có thể thử lại', () => {
    expect(() => parseJson('không phải JSON')).toThrow('Không đọc được')
    expect(() => parseJson('{"a": }')).toThrow('Không đọc được')
    for (const bad of [null, [], {}, { answers: 'x' }, { answers: [] }, { answers: [null, 'x', []] }]) {
      expect(() => cleanEvaluation(bad, session())).toThrow('không trả về phần chấm điểm')
    }
    expect(() => cleanEvaluation({ answers: [row({ relevance: 'cao' })] }, session())).toThrow('điểm không hợp lệ')
  })

  it('mọi trường đều về đúng kiểu mà trang kết quả cần', () => {
    const wild = row({ question: { a: 1 }, answer: 5, relevance: '7/10', clarity: 99, structure: -3, strengths: 'một ý', improvements: { x: 1 }, sentences: [null, 'x', { text: 3 }, { text: {} }], better: ['x'], model_answer: null })
    const { answers, summary, overall } = cleanEvaluation({ answers: [wild], summary: { x: 1 } }, session())
    expect(answers[0]).toMatchObject({ answer: '5', relevance: 7, clarity: 10, structure: 1, strengths: ['một ý'], improvements: [], better: '', model: '' })
    expect(answers[0].sentenceIssues).toEqual([{ index: -1, text: '3', issue: '', fix: '' }])
    expect(typeof answers[0].question).toBe('string')
    expect(typeof summary).toBe('string')
    expect(Number.isFinite(overall.avg)).toBe(true)
  })

  it('ghi nhận hết giờ và câu bỏ trống theo dữ liệu thật của app', () => {
    const s = session()
    const { answers } = cleanEvaluation({ answers: s.plan.map(() => row({ answer: '(không trả lời)', relevance: 9 })) }, s)
    expect(answers[0]).toMatchObject({ timedOut: true, answer: 'I built it.', relevance: 9 })
    s.answers[1].push({ text: '', timedOut: true, spoken: false })
    expect(cleanEvaluation({ answers: s.plan.map(() => row({ answer: 'bịa', relevance: 9 })) }, s).answers[1])
      .toMatchObject({ timedOut: true, answer: '', relevance: 1, strengths: [] })
  })
})

describe('AI chấm thiếu câu', () => {
  // said: câu trả lời cho từng câu chính, '' là im lặng đến hết giờ, undefined là chưa được hỏi.
  const sessionOf = (...said) => {
    const s = createAiSession(ctx)
    said.forEach((text, i) => { if (text !== undefined) s.answers[i].push({ text, timedOut: !text, spoken: false }) })
    return s
  }

  it('câu im lặng bị AI bỏ qua vẫn được tính là bỏ trống, không được thưởng', () => {
    const result = cleanEvaluation({ answers: [row({ relevance: 9, clarity: 9, structure: 9 })] }, sessionOf('mine', '', ''))
    expect(result.answers.map((a) => [a.answer, a.timedOut, a.relevance])).toEqual([['I built it.', false, 9], ['', true, 1], ['', true, 1]])
    expect(pointsForResult(result, true)).toBe(9)
  })

  it('chấm thiếu câu đã trả lời thì báo lỗi để thử lại', () => {
    expect(() => cleanEvaluation({ answers: [row()] }, sessionOf('a', 'b', 'c'))).toThrow('chấm thiếu')
  })

  it('không báo thiếu khi app chỉ đoán được thứ tự câu hỏi, và không thêm câu chưa được hỏi', () => {
    expect(cleanEvaluation({ answers: [row()] }, { ...sessionOf('a', 'b'), guessed: true }).answers).toHaveLength(1)
    expect(cleanEvaluation({ answers: [row()] }, sessionOf('a')).answers).toHaveLength(1)
  })
})

it('bản nháp AI không chứa CV/JD và mở lại được', async () => {
  stubAi('[CÂU 1] Q1?')
  const c = customCtx(3)
  const session = createAiSession(c)
  await aiStart(session)
  const saved = JSON.parse(JSON.stringify(packAiSession(session)))
  expect(JSON.stringify(saved)).not.toMatch(/CV_FULL|JD_FULL/)
  const back = unpackAiSession({ ...c, custom: { ...c.custom, cvText: '', jdText: '' } }, saved)
  expect(back.messages[0].role).toBe('system')
  expect(back.messages.slice(1)).toEqual(session.messages.slice(1))
})
