import { afterEach, expect, it, vi } from 'vitest'
import { answeredCount, loadDraft, removeDraft, saveDraft } from '../../src/services/drafts.js'
import { createEngine } from '../../src/lib/interviewEngine.js'
import { deleteUser, loginDemo } from '../../src/services/auth.js'

const setup = { companyId: 'pixelstart', careerId: 'it', topicId: 1, personaId: 'hr', language: 'en', position: 'Intern', mode: 'demo' }
const draftOf = (over) => ({ setup, engine: { mode: 'demo', session: {} }, messages: [], input: '', step: null, timeLeft: null, ...over })
afterEach(() => { vi.useRealTimers() })

it('lưu nháp demo rồi làm tiếp đúng chỗ', async () => {
  const engine = createEngine(setup)
  await engine.start()
  await engine.reply('short', false, false)
  saveDraft('u', draftOf({ engine: engine.pack(), messages: [{ role: 'candidate', text: 'short' }], input: 'đang gõ', timeLeft: 42 }))
  const d = loadDraft('u')
  expect(d).toMatchObject({ input: 'đang gõ', timeLeft: 42 })
  expect(answeredCount(d)).toBe(1)
  const again = createEngine(d.setup, { saved: d.engine })
  expect(again.index()).toBe(engine.index())
  expect((await again.reply('more detail', false, false)).messages.length).toBeGreaterThan(0)
}, 15_000)

it('mỗi tài khoản một bản, không lưu CV/JD', () => {
  saveDraft('u', draftOf({ setup: { ...setup, custom: { role: 'Dev', cvText: 'CV_FULL', jdText: 'JD_FULL', plan: [] } } }))
  expect(localStorage.getItem('palspeak:draft:u')).not.toMatch(/CV_FULL|JD_FULL/)
  expect(loadDraft('other')).toBeNull()
  removeDraft('u')
  expect(loadDraft('u')).toBeNull()
})

it('bỏ qua bản nháp quá hạn hoặc hỏng', () => {
  vi.useFakeTimers()
  saveDraft('u', draftOf())
  expect(loadDraft('u')).not.toBeNull()
  vi.advanceTimersByTime(4 * 86_400_000)
  expect(loadDraft('u')).toBeNull()
  for (const bad of ['{', '{}', '5', '{"version":1}']) {
    localStorage.setItem('palspeak:draft:u', bad)
    expect(loadDraft('u')).toBeNull()
  }
})

it('xóa tài khoản thì xóa cả bản nháp', async () => {
  const u = await loginDemo('student')
  saveDraft(u.id, draftOf())
  await deleteUser(u.id)
  expect(localStorage.getItem(`palspeak:draft:${u.id}`)).toBeNull()
})
