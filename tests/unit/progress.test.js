import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { completeLesson, groupKey, isCompanyUnlocked, isTopicUnlocked, levelOf, loadProgress, markStarted, pointsFor, pointsForResult, recordSession, resetProgress, saveProgress, saveSurvey, sessionLabel, statsOf, streakOf } from '../../src/lib/progress.js'
import { awardBadges } from '../../src/lib/achievements.js'
import { COMPANIES } from '../../src/data/content.js'

const company = (id) => COMPANIES.find((c) => c.id === id)
const session = (patch = {}) => ({ id: 's1', companyId: 'pixelstart', topicId: 1, avg: 7, earned: 26, language: 'en', ...patch })

beforeEach(() => { vi.useFakeTimers({ now: new Date(2026, 11, 24, 12) }) })
afterEach(() => { vi.useRealTimers() })

describe('điểm rèn luyện và mở khóa', () => {
  it('tính điểm theo điểm trung bình và thưởng thời gian', () => {
    expect(pointsFor(8, false)).toBe(24)
    expect(pointsFor(8, true)).toBe(29)
  })

  it('bài học chỉ cộng điểm lần đầu', () => {
    const first = completeLesson(resetProgress(), 1)
    expect(first).toMatchObject({ earned: 5, progress: { points: 5 } })
    expect(completeLesson(first.progress, 1).earned).toBe(0)
  })

  it('mở doanh nghiệp theo điểm, mở chủ đề theo thứ tự, chế độ trình bày mở tất cả', () => {
    const p = { ...resetProgress(), points: 60 }
    expect(isCompanyUnlocked(p, company('novatech'))).toBe(true)
    expect(isCompanyUnlocked(p, company('globalcore'))).toBe(false)
    expect(isTopicUnlocked(p, 'pixelstart', 2)).toBe(false)
    expect(isTopicUnlocked(recordSession(p, session()), 'pixelstart', 2)).toBe(true)
    const presenter = { ...p, presenter: true }
    expect(isCompanyUnlocked(presenter, company('globalcore'))).toBe(true)
    expect(isTopicUnlocked(presenter, 'globalcore', 3)).toBe(true)
  })

  it('xếp cấp độ theo mốc 0/60/150/300', () => {
    expect([0, 59, 60, 150, 300].map((n) => levelOf(n).index)).toEqual([0, 0, 1, 2, 3])
    expect(levelOf(300)).toMatchObject({ next: null, pct: 100 })
  })
})

describe('lịch sử', () => {
  it('ghi buổi mới lên đầu, giữ điểm tốt nhất và tối đa 50 buổi', () => {
    let p = recordSession(resetProgress(), session({ avg: 8 }))
    p = recordSession(p, session({ id: 's2', avg: 5 }))
    expect(p.history.map((h) => h.id)).toEqual(['s2', 's1'])
    expect(p.done['pixelstart:1']).toBe(8)
    expect(p.points).toBe(52)
    for (let i = 0; i < 60; i++) p = recordSession(p, session({ id: `x${i}` }))
    expect(p.history).toHaveLength(50)
  })

  it('buổi theo CV & JD cộng điểm nhưng không mở chủ đề', () => {
    const cv = session({ kind: 'cv', cv: { role: 'Tester', company: 'ABC' }, companyId: undefined, topicId: undefined })
    const p = recordSession(resetProgress(), cv)
    expect(p.points).toBe(26)
    expect(p.done).toEqual({})
    expect(groupKey(cv)).toBe('cv:ABC:Tester')
    expect(sessionLabel(cv).title).toBe('ABC · Tester')
  })

  it('lưu khảo sát đúng buổi', () => {
    const p = saveSurvey(recordSession(resetProgress(), session()), 's1', { helpful: 5, realism: 4 })
    expect(p.history[0].survey).toMatchObject({ helpful: 5, realism: 4 })
  })

  it('tính chuỗi ngày và thống kê', () => {
    const at = (day) => new Date(2026, 11, day, 9).toISOString()
    const history = [session({ at: at(23), avg: 8 }), session({ at: at(22), avg: 6 }), session({ at: at(20), avg: 4 })]
    expect(streakOf(history)).toBe(2)
    expect(statsOf({ history })).toMatchObject({ sessions: 3, avg: 6, best: 8 })
    expect(statsOf(resetProgress())).toMatchObject({ sessions: 0, avg: 0, best: 0, streak: 0 })
  })

  it('lưu riêng theo từng tài khoản', () => {
    saveProgress('a', markStarted(resetProgress()))
    expect(loadProgress('a').started).toBe(1)
    expect(loadProgress('b').started).toBe(0)
  })
})

it('trao huy hiệu một lần', () => {
  const first = awardBadges(recordSession(resetProgress(), session()))
  expect(first.newly.map((b) => b.id)).toEqual(['first', 'english'])
  expect(awardBadges(first.progress).newly).toEqual([])
})

describe('câu bỏ trống', () => {
  const a = (answer, n = 9) => ({ answer, relevance: n, clarity: n, structure: n })

  it('bỏ trống cả buổi: 0 điểm, không thưởng thời gian, không mở chủ đề tiếp theo', () => {
    const result = { answers: [a('', 1), a('  ', 1), a(undefined, 1)] }
    expect(pointsForResult(result, true)).toBe(0)
    const p = recordSession(resetProgress(), { id: 'x', companyId: 'pixelstart', topicId: 1, avg: 1, earned: 0, result })
    expect(p.points).toBe(0)
    expect(p.history).toHaveLength(1)
    expect(isTopicUnlocked(p, 'pixelstart', 2)).toBe(false)
  })

  it('bỏ trống một phần: chỉ tính câu có trả lời và mất thưởng thời gian', () => {
    expect(pointsForResult({ answers: [a('có'), a('', 1), a('có')] }, true)).toBe(18)
  })

  it('trả lời đủ thì tính như trước', () => {
    expect(pointsForResult({ answers: [a('có', 8), a('có', 8)] }, true)).toBe(pointsFor(8, true))
  })
})

it('báo khi trình duyệt không lưu được', () => {
  expect(saveProgress('u', resetProgress())).toBe(true)
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new DOMException('full', 'QuotaExceededError') } })
  expect(saveProgress('u', resetProgress())).toBe(false)
  expect(saveProgress(null, resetProgress())).toBe(true)
})
