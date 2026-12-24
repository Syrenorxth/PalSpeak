import { describe, expect, it } from 'vitest'
import { CAREERS, COMPANIES, PERSONAS, QUESTIONS, SITUATION_CHANGES, TOPICS, companiesOf, defaultPersonaOf, lessonFor, modelAnswerFor, personasOf, stageIds } from '../../src/data/content.js'

describe('nội dung luyện tập', () => {
  it('có 4 ngành, mỗi ngành 3 doanh nghiệp theo mốc 0/60/150 điểm', () => {
    expect(CAREERS.map((c) => c.id)).toEqual(['it', 'marketing', 'finance', 'sales'])
    for (const c of CAREERS) expect(companiesOf(c.id).map((x) => x.unlockPoints)).toEqual([0, 60, 150])
    expect(COMPANIES).toHaveLength(12)
  })

  it.each(CAREERS.map((c) => c.id))('ngành %s có đủ bài học, người phỏng vấn, câu hỏi và câu mẫu song ngữ', (career) => {
    expect(personasOf(career).every(Boolean)).toBe(true)
    for (const topic of TOPICS) {
      expect(lessonFor(topic.id, career).blocks.length).toBeGreaterThan(0)
      expect(PERSONAS[defaultPersonaOf(topic, career)]).toBeDefined()
      const ids = topic.stages.flatMap((s) => stageIds(s, career))
      expect(ids.length).toBeGreaterThan(0)
      for (const id of ids) {
        for (const lang of ['vi', 'en']) {
          expect(QUESTIONS[id]?.[lang], `${id}.${lang}`).toBeTruthy()
          expect(modelAnswerFor(id, career, lang, 'X'), `câu mẫu ${id}.${lang}`).toBeTruthy()
        }
      }
    }
  })

  it('tình huống thay đổi có đủ hai ngôn ngữ và câu mẫu', () => {
    for (const q of SITUATION_CHANGES) {
      for (const lang of ['vi', 'en']) {
        expect(q[lang]).toBeTruthy()
        expect(modelAnswerFor(q.id, 'it', lang)).toBeTruthy()
      }
    }
  })

  it('thay tên doanh nghiệp vào câu mẫu', () => {
    const text = modelAnswerFor('b5', 'it', 'en', 'PixelStart')
    expect(text).toContain('PixelStart')
    expect(text).not.toContain('{company}')
  })
})
