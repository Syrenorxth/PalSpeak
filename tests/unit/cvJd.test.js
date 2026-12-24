import { expect, it, vi } from 'vitest'
import { analyzeCvJd, readFileText } from '../../src/lib/cvJd.js'

const cv = 'Nguyen Van A. Project: shop website built with React, 3 members, I did the frontend. Skills: React, SQL, English, Git.'
const jd = 'Công ty ABC tuyển Fresher Frontend Developer. Mô tả: làm việc với React, TypeScript, CSS, Git.'

it('quét theo từ khóa khi không dùng AI', async () => {
  const { analysis, warning } = await analyzeCvJd({ cv, jd, useAi: false })
  expect(warning).toBe('')
  expect(analysis).toMatchObject({ role: 'Fresher Frontend Developer', company: 'ABC', level: 'Fresher', careerId: 'it', match: 50, mode: 'demo' })
  expect(analysis.plan).toHaveLength(6)
  expect(analysis.plan.every((q) => q.vi && q.en && q.outline && q.kw.length)).toBe(true)
})

it('AI lỗi thì chuyển sang quét theo từ khóa và báo lý do', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 500 })))
  const { analysis, warning } = await analyzeCvJd({ cv, jd, useAi: true })
  expect(analysis.mode).toBe('demo')
  expect(warning).toContain('500')
})

it('đọc file văn bản, từ chối file lạ hoặc quá ngắn', async () => {
  expect(await readFileText(new File([cv], 'cv.txt'))).toBe(cv)
  await expect(readFileText(new File([cv], 'cv.exe'))).rejects.toThrow('Chỉ hỗ trợ')
  await expect(readFileText(new File(['ngắn'], 'cv.txt'))).rejects.toThrow('quá ngắn')
})
