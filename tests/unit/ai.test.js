import { describe, expect, it, vi } from 'vitest'
import { aiEvaluate, aiReply, aiStart, chat, createAiSession, parseJson } from '../../src/lib/aiEngine.js'
import { onRequestPost } from '../../functions/api/chat.js'

// Nhà cung cấp AI luôn được giả lập, không gọi mạng thật.
const ctx = { companyId: 'pixelstart', careerId: 'it', topicId: 1, personaId: 'hr', language: 'en', position: 'Intern' }
const reply = (content) => Response.json({ choices: [{ message: { content } }] })

describe('người phỏng vấn AI', () => {
  it('đi hết một buổi ngắn và chấm điểm', async () => {
    const evaluation = { answers: [{ question: 'Q1', answer: 'I built an app. It works.', relevance: 8, clarity: 12, structure: 6, strengths: ['ok'], improvements: [], sentences: [{ text: 'It works.', issue: 'mơ hồ', fix: 'x' }] }], summary: 'Tốt' }
    const queue = ['Hello, Q1?', '[HỎI LẠI] Any questions?', 'Bye. [KẾT THÚC]', '```json\n' + JSON.stringify(evaluation) + '\n```']
    const fetchMock = vi.fn(async () => reply(queue.shift()))
    vi.stubGlobal('fetch', fetchMock)

    const session = createAiSession(ctx)
    expect((await aiStart(session))[0]).toMatchObject({ kind: 'question', text: 'Hello, Q1?', ask: true })
    expect((await aiReply(session, 'I built an app. It works.', false)).messages[0]).toMatchObject({ kind: 'reverse', text: 'Any questions?' })
    expect(await aiReply(session, 'What is the team size?', false)).toMatchObject({ done: true, messages: [{ kind: 'closing', text: 'Bye.' }] })

    const result = await aiEvaluate(session)
    expect(result).toMatchObject({ mode: 'ai', summary: 'Tốt', reverse: { text: 'What is the team size?' } })
    expect(result.answers[0]).toMatchObject({ relevance: 8, clarity: 10, structure: 6, sentenceIssues: [{ index: 1 }] })
    expect(JSON.parse(fetchMock.mock.lastCall[1].body).messages[0].content).not.toContain('What is the team size?')
  })

  it('báo lỗi rõ khi máy chủ AI hỏng', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('quota', { status: 429 })))
    await expect(chat([])).rejects.toThrow('429')
    expect(() => parseJson('không phải JSON')).toThrow('Không đọc được')
  })
})

describe('POST /api/chat', () => {
  const env = { AI_API_KEY: 'test-key', AI_BASE_URL: 'https://ai.example/v1/', AI_MODEL: 'server-model' }
  const call = (body, e = env) => onRequestPost({ request: new Request('https://app.example/api/chat', { method: 'POST', body }), env: e })

  it('từ chối khi thiếu cấu hình hoặc dữ liệu sai', async () => {
    expect((await call('{}', {})).status).toBe(503)
    expect((await call('not json')).status).toBe(400)
    expect((await call('{}')).status).toBe(400)
  })

  it('gọi AI bằng key và model của máy chủ, không trả key về trình duyệt', async () => {
    const fetchMock = vi.fn(async () => reply('hi'))
    vi.stubGlobal('fetch', fetchMock)
    const res = await call(JSON.stringify({ model: 'client-model', messages: [{ role: 'user', content: 'x' }], extra: 1 }))
    const [url, init] = fetchMock.mock.lastCall
    expect(url).toBe('https://ai.example/v1/chat/completions')
    expect(init.headers.Authorization).toBe('Bearer test-key')
    expect(JSON.parse(init.body)).toEqual({ model: 'server-model', messages: [{ role: 'user', content: 'x' }], temperature: 0.7 })
    expect(res.status).toBe(200)
    expect(JSON.stringify([...res.headers]) + (await res.text())).not.toContain('test-key')
  })
})
