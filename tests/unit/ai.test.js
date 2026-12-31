// Trình duyệt + máy chủ chạy cùng nhau; chỉ nhà cung cấp AI bên ngoài là giả lập.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { postApi, setAccessCode } from '../../src/lib/aiClient.js'
import { aiEvaluate, aiReply, aiStart, createAiSession, packAiSession, unpackAiSession } from '../../src/lib/aiEngine.js'
import { createEngine } from '../../src/lib/interviewEngine.js'
import { pointsForResult } from '../../src/lib/progress.js'
import { SCORING_VERSION } from '../../src/data/rubric.js'
import { REVERSE_QUESTION } from '../../src/data/content.js'
import { SIMULATED, connect, sentTo } from './helpers/server.js'

const ctx = { companyId: 'pixelstart', careerId: 'it', topicId: 1, personaId: 'hr', language: 'en', position: 'Intern', mode: 'ai' }
const longPlan = (n) => Array.from({ length: n }, (_, i) => ({ kind: 'behavior', stage: `B${i}`, vi: `Câu ${i}?`, en: `Main ${i}?`, kw: ['x'], outline: 'dàn ý' }))
const customCtx = (n) => ({ ...ctx, custom: { role: 'Dev', company: 'ABC', level: 'Intern', careerId: 'it', jdSummary: 'jd', cvSummary: 'cv', jdText: 'JD_FULL', cvText: 'CV_FULL', plan: longPlan(n) } })

const next = (text = 'Thank you.') => ({ action: 'next', text })
const dig = (text = 'Can you say more?') => ({ action: 'followup', text })
const row = (n, over = {}) => ({ n, relevance: 7, clarity: 7, structure: 7, strengths: ['tốt'], improvements: [], sentences: [], better: '', model_answer: 'M', ...over })
const promptOf = (body) => body.messages.map((m) => m.content).join('\n')
const REAL = 'I worked on a small shop website with two friends and I was in charge of the payment page. We finished it in ten weeks.'

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })

describe('dẫn dắt buổi phỏng vấn', () => {
  it('máy chủ giữ thứ tự: mỗi câu chính đúng một lần, đúng nguyên văn, tối đa một câu đào sâu', async () => {
    const n = 8
    // AI lúc nào cũng muốn đào sâu; khi máy chủ không cho phép nữa thì phải đi tiếp.
    await connect({ provider: (body) => (body.response_format.json_schema.schema.properties.action && promptOf(body).includes('"followup"') ? dig() : promptOf(body).includes('"action":"next"') ? next() : { text: 'Hello.' }) })
    const session = createAiSession(customCtx(n))
    const seen = await aiStart(session)
    const indexes = [session.index]
    let res
    do {
      res = await aiReply(session, 'answer', false)
      seen.push(...res.messages)
      indexes.push(session.index)
    } while (!res.done)
    expect(seen.filter((m) => m.kind === 'question').map((m) => m.text)).toEqual(longPlan(n).map((q) => q.en))
    expect(seen.filter((m) => m.kind === 'followup')).toHaveLength(n)
    expect(seen.filter((m) => m.kind === 'reverse').map((m) => m.text)).toEqual([REVERSE_QUESTION.en])
    expect(indexes).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8])
  })

  it('trình duyệt chỉ gửi lựa chọn và hội thoại, không gửi lời nhắc', async () => {
    const { api } = await connect({ provider: [{ text: 'Hi.' }] })
    await aiStart(createAiSession(ctx))
    const body = JSON.parse(api.mock.lastCall[1].body)
    expect(body).toEqual({ setup: { companyId: 'pixelstart', topicId: 1, personaId: 'hr', language: 'en', position: 'Intern', plan: ['b1', expect.stringMatching(/^b[234]$/), 'b5'] }, turns: [] })
  })

  it('bỏ câu hỏi AI tự chen vào lời dẫn', async () => {
    await connect({ provider: [{ text: 'Hi, I am Lan. How old are you? Relax.' }, next('What is your salary?')] })
    const session = createAiSession(ctx)
    expect((await aiStart(session)).map((m) => m.text)).toEqual(['Hi, I am Lan. Relax.', 'Tell me about yourself.'])
    expect((await aiReply(session, REAL, false)).messages).toHaveLength(1)
  })

  it('hết giờ thì không đào sâu, kể cả khi AI muốn', async () => {
    const { provider } = await connect({ provider: [{ text: 'Hi.' }, dig(), next()] })
    const session = createAiSession(ctx)
    await aiStart(session)
    await aiReply(session, '', true)
    expect(session.index).toBe(1)
    expect(provider).toHaveBeenCalledTimes(3) // lần đầu AI trả lời sai luật nên bị gọi lại
  })
})

describe('chấm điểm', () => {
  const sessionOf = (...said) => {
    const s = createAiSession(ctx)
    said.forEach((text, q) => s.turns.push({ who: 'interviewer', q, text: 'Q' }, { who: 'candidate', q, text, timedOut: !text, spoken: false }))
    return s
  }

  it('mỗi câu đúng một kết quả, ghép theo số câu dù AI trả về lộn xộn', async () => {
    await connect({ provider: [{ results: [row(3, { relevance: 3 }), row(1, { relevance: 9 }), row(2, { relevance: 5 }), row(9)], summary: 'Ổn' }] })
    const result = await aiEvaluate(sessionOf(`${REAL} A`, `${REAL} B`, `${REAL} C`))
    expect(result.answers.map((a) => [a.relevance, a.answer.at(-1)])).toEqual([[9, 'A'], [5, 'B'], [3, 'C']])
    expect(result).toMatchObject({ mode: 'ai', summary: 'Ổn', scoring: { version: SCORING_VERSION, engine: 'ai' } })
  })

  it('AI chấm thiếu câu: chỉ hỏi lại câu còn thiếu', async () => {
    const { provider } = await connect({ provider: [{ results: [row(1)], summary: 'S' }, { results: [row(2), row(3)], summary: '' }] })
    const result = await aiEvaluate(sessionOf(REAL, REAL, REAL))
    expect(result.answers).toHaveLength(3)
    expect(provider).toHaveBeenCalledTimes(2)
    expect(promptOf(sentTo(provider))).toContain('Hãy chấm đúng 2 câu có số: 2, 3.')
  })

  it.each([
    ['thiếu mãi', { results: [row(1)] }],
    ['chấm một câu hai lần', { results: [row(1), row(2), row(2)] }],
    ['điểm không phải số', { results: [row(1), row(2, { clarity: 'cao' })] }],
    ['điểm ngoài thang', { results: [row(1), row(2, { relevance: 100 })] }],
    ['thiếu một tiêu chí', { results: [row(1), { ...row(2), structure: undefined }] }],
    ['không có results', { answers: [row(1), row(2)] }],
    ['không phải JSON', 'Câu trả lời rất tốt!']
  ])('%s: báo lỗi rõ để thử lại, không cho điểm bừa', async (_n, bad) => {
    const { provider } = await connect({ provider: () => bad })
    await expect(aiEvaluate(sessionOf(REAL, REAL))).rejects.toMatchObject({ status: 502, code: 'invalid_ai', message: expect.stringContaining('Hãy thử lại') })
    expect(provider).toHaveBeenCalledTimes(2)
  })

  it('giữ nguyên câu trả lời gốc, bỏ câu trích mà người học không hề nói', async () => {
    const said = 'I built the cart. We sold a lot of things.'
    await connect({ provider: [{ results: [row(1, { answer: 'AI chép sai', sentences: [{ text: 'we sold a lot of things', issue: 'mơ hồ', fix: 'x' }, { text: 'I am a genius.', issue: 'bịa', fix: 'y' }, null, 'x'] })] }] })
    const [a] = (await aiEvaluate(sessionOf(said))).answers
    expect(a.answer).toBe(said)
    expect(a.sentenceIssues).toEqual([{ index: 1, text: 'we sold a lot of things', issue: 'mơ hồ', fix: 'x' }])
  })

  it('câu bỏ trống không gửi cho AI, luôn được điểm tối thiểu', async () => {
    const { provider } = await connect({ provider: [{ results: [row(1, { relevance: 9, clarity: 9, structure: 9 })] }] })
    const result = await aiEvaluate(sessionOf(REAL, '', ''))
    expect(result.answers.map((a) => [a.relevance, a.timedOut])).toEqual([[9, false], [1, true], [1, true]])
    expect(promptOf(sentTo(provider))).toContain('có số: 1.')
    expect(pointsForResult(result, true)).toBe(9)
  })

  it('im lặng cả buổi: có kết quả mà không tốn lượt AI', async () => {
    const { provider } = await connect()
    expect((await aiEvaluate(sessionOf('', ''))).overall.avg).toBe(1)
    expect(provider).not.toHaveBeenCalled()
  })

  it('mọi trường phụ sai kiểu đều về đúng kiểu mà trang kết quả cần', async () => {
    await connect({ provider: [{ results: [row(1, { relevance: '7/10', strengths: 'một ý', improvements: { x: 1 }, sentences: 5, better: ['x'], model_answer: null })], summary: { x: 1 } }] })
    const { answers, summary } = await aiEvaluate(sessionOf(REAL))
    expect(answers[0]).toMatchObject({ relevance: 7, strengths: ['một ý'], improvements: [], sentenceIssues: [], model: '' })
    expect(typeof answers[0].better).toBe('string')
    expect(typeof summary).toBe('string')
  })
})

describe('AI lỗi giữa buổi', () => {
  it('gọi lại sau lỗi không mất và không nhân đôi câu trả lời', async () => {
    await connect({ provider: [{ text: 'Hi.' }, new Response('x', { status: 503 }), new TypeError('offline'), new DOMException('x', 'TimeoutError'), next()] })
    const session = createAiSession(ctx)
    await aiStart(session)
    const before = JSON.stringify(session)
    await expect(aiReply(session, 'mine', false)).rejects.toThrow('đang gặp sự cố')
    await expect(aiReply(session, 'mine', false)).rejects.toThrow('Không kết nối')
    await expect(aiReply(session, 'mine', false)).rejects.toMatchObject({ code: 'timeout' })
    expect(JSON.stringify(session)).toBe(before)
    await aiReply(session, 'mine', false)
    expect(session.turns.filter((t) => t.who === 'candidate')).toEqual([{ who: 'candidate', q: 0, text: 'mine', timedOut: false, spoken: false }])
  })

  it('chuyển sang demo giữ câu hỏi, câu đã trả lời và làm tiếp đến khi có điểm', async () => {
    await connect({ provider: [{ text: 'Hi.' }, next(), new Response('x', { status: 500 })] })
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

  it('hủy yêu cầu khi thoát; máy chủ treo thì báo quá lâu', async () => {
    const hang = (_u, { signal }) => new Promise((_r, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
    vi.stubGlobal('fetch', hang)
    const controller = new AbortController()
    const pending = postApi('x', {}, controller.signal)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    vi.useFakeTimers()
    const check = expect(postApi('x', {})).rejects.toThrow('quá lâu')
    await vi.advanceTimersByTimeAsync(96_000)
    await check
    vi.useRealTimers()
  })

  it('gửi mã truy cập, báo đúng lý do của máy chủ, không nuốt phản hồi lạ', async () => {
    setAccessCode(' mã-lớp ')
    const http = vi.fn(async () => Response.json({ error: 'Cần mã', code: 'access' }, { status: 401 }))
    vi.stubGlobal('fetch', http)
    await expect(postApi('x', {})).rejects.toMatchObject({ message: 'Cần mã', code: 'access', status: 401 })
    expect(decodeURIComponent(http.mock.lastCall[1].headers['X-Access-Code'])).toBe('mã-lớp')
    for (const body of ['<html>', 'null', '{}', '{"messages":[{"text":"x"}],"index":0}']) {
      http.mockResolvedValue(new Response(body))
      await expect(aiStart(createAiSession(ctx))).rejects.toThrow('không đọc được')
    }
  })
})

describe('bản nháp', () => {
  it('không chứa CV/JD, mở lại rồi làm tiếp đúng câu', async () => {
    await connect({ provider: [{ text: 'Hi.' }, next(), next()] })
    const c = customCtx(3)
    const session = createAiSession(c)
    await aiStart(session)
    await aiReply(session, 'a', false)
    const saved = JSON.parse(JSON.stringify(packAiSession(session)))
    expect(JSON.stringify(saved)).not.toMatch(/CV_FULL|JD_FULL/)
    const back = unpackAiSession(c, saved)
    expect(back.index).toBe(1)
    await aiReply(back, 'b', false)
    expect(back.index).toBe(2)
  })

  it('bản nháp của phiên bản trước vẫn làm tiếp và chấm được', async () => {
    const plan = createAiSession(ctx).plan
    const said = (text) => ({ text, timedOut: false, spoken: false })
    const old = { plan, index: 1, answers: [[said(REAL), said('more')], [said(REAL)], []], reverseAsked: false, reverse: null, localReverse: false, guessed: false, messages: [], transcript: [], turns: 4 }
    await connect({ provider: [next(), next(), { text: 'Bye.' }, { results: [row(1), row(2), row(3)] }] })
    const session = unpackAiSession(ctx, old)
    await aiReply(session, 'my follow-up', false)
    expect(session.index).toBe(2)
    await aiReply(session, REAL, false)
    expect((await aiReply(session, 'No.', false)).done).toBe(true)
    const result = await aiEvaluate(session)
    expect(result.answers.map((a) => a.answer)).toEqual([`${REAL} more`, `${REAL} my follow-up`, REAL])
    expect(result.reverse.text).toBe('No.')
  })
})

describe('AI mô phỏng', () => {
  it('đi hết buổi qua đúng máy chủ, không gọi mạng, luôn được ghi nhãn mô phỏng', async () => {
    for (const language of ['en', 'vi']) {
      const { provider } = await connect({ env: SIMULATED })
      const engine = createEngine({ ...ctx, language, topicId: 3 })
      await engine.start()
      expect(engine.label()).toBe('simulated')
      let res
      let turns = 0
      do res = await engine.reply(REAL, false, false)
      while (!res.done && turns++ < 20)
      const result = await engine.evaluate()
      expect(result).toMatchObject({ mode: 'simulated', scoring: { engine: 'simulated', version: SCORING_VERSION } })
      expect(result.answers).toHaveLength(3)
      expect(result.summary).toContain('ước tính')
      expect(provider).not.toHaveBeenCalled()
    }
  })
})
