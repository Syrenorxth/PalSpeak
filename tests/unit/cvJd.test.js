import { describe, expect, it, vi } from 'vitest'
import JSZip from 'jszip'
import { analyzeCvJd, readFileText } from '../../src/lib/cvJd.js'
import { SIMULATED, connect } from './helpers/server.js'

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

it('quét bằng AI đi qua máy chủ: chỉ gửi CV và JD, AI trả lời hỏng thì gọi lại một lần', async () => {
  const q = { kind: 'tech', vi: 'Câu?', en: 'Q?', stage: 'A', kw: ['React'], outline: 'x', model_vi: 'a', model_en: 'b' }
  const { api, provider } = await connect({ provider: ['hỏng', { role: 'Dev', company: 'ABC', career: 'it', level: 'Fresher', match: 80, questions: Array(6).fill(q) }] })
  const { analysis, warning } = await analyzeCvJd({ cv, jd, useAi: true })
  expect(warning).toBe('')
  expect(analysis).toMatchObject({ mode: 'ai', match: 80, role: 'Dev' })
  expect(analysis.plan).toHaveLength(6)
  expect(Object.keys(JSON.parse(api.mock.lastCall[1].body))).toEqual(['cv', 'jd'])
  expect(provider).toHaveBeenCalledTimes(2)
})

it('quét bằng AI mô phỏng được ghi nhãn riêng', async () => {
  await connect({ env: SIMULATED })
  const { analysis } = await analyzeCvJd({ cv, jd, useAi: true })
  expect(analysis).toMatchObject({ mode: 'simulated', role: 'Fresher Frontend Developer' })
  expect(analysis.plan).toHaveLength(6)
})

describe('so khớp CV và JD', () => {
  const scan = async (cvText, jdText, extra) => (await analyzeCvJd({ cv: cvText, jd: jdText, useAi: false, ...extra })).analysis

  it('không nhầm International, Internal với Intern', async () => {
    expect((await scan(cv, 'International company with internal tools. React developer.')).level).toBe('Fresher')
    for (const t of ['Intern Developer', 'Internship program', 'Summer interns', 'Thực tập sinh']) expect((await scan(cv, t)).level).toBe('Intern')
  })

  it('không nhận ra kỹ năng nào thì không bịa phần trăm', async () => {
    const a = await scan(cv, 'Cần người chăm chỉ, trung thực, đi làm đúng giờ.')
    expect(a.match).toBeNull()
    expect(a.summary).toContain('chưa đủ thông tin')
    expect(a.gaps[0]).toContain('Chưa nhận ra')
  })

  it('nhận ra cùng kỹ năng viết bằng hai thứ tiếng, chỉ tính một lần', async () => {
    const a = await scan('Skills: English, teamwork, React.', 'Yêu cầu: tiếng Anh (English), làm việc nhóm, React.')
    expect(a.match).toBe(100)
    expect(a.strengths).toHaveLength(3)
  })

  it('AI hiểu nhầm "role" là người phỏng vấn thì lấy tên vị trí từ JD', async () => {
    const q = { vi: 'Câu?', en: 'Q?' }
    const roleOf = async (role, company = 'ABC') => {
      vi.stubGlobal('fetch', vi.fn(async () => Response.json({ analysis: { role, company, questions: [q, q, q] }, simulated: false })))
      return (await analyzeCvJd({ cv, jd, useAi: true })).analysis
    }
    for (const wrong of ['interview', 'Interviewer', 'người phỏng vấn', '...', '']) expect((await roleOf(wrong)).role).toBe('Fresher Frontend Developer')
    expect((await roleOf('UX Interviewer Lead')).role).toBe('UX Interviewer Lead')
    expect((await roleOf('Dev', 'tên công ty trong JD')).company).toBe('')
  })

  it('AI trả về sai kiểu dữ liệu vẫn an toàn cho giao diện', async () => {
    const q = { vi: 'Câu?', en: 'Q?', stage: {}, kw: 'x', outline: 1, model_vi: [] }
    const data = { role: { a: 1 }, company: 5, match: 'cao', strengths: 'một ý', gaps: null, questions: [q, q, q, null, { vi: 1 }] }
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ analysis: data, simulated: false })))
    const { analysis } = await analyzeCvJd({ cv, jd, useAi: true })
    expect(analysis).toMatchObject({ mode: 'ai', match: null, company: '5', strengths: ['một ý'], gaps: [] })
    expect(typeof analysis.role).toBe('string')
    expect(analysis.plan).toHaveLength(3)
  })
})

it('đọc file Word bằng thư viện đi kèm app', async () => {
  const zip = new JSZip()
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
  zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
  zip.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Nguyễn Văn An, dự án bán hàng dùng React và SQL, phụ trách giao diện, nhóm 3 người, kết quả tốt.</w:t></w:r></w:p></w:body></w:document>')
  // Bản Node của mammoth nhận Buffer; bản trình duyệt (arrayBuffer) được kiểm tra ở tests/e2e/files.spec.js.
  const mammoth = (await import('mammoth')).default
  const { value } = await mammoth.extractRawText({ buffer: await zip.generateAsync({ type: 'nodebuffer' }) })
  expect(value).toContain('Nguyễn Văn An')
})
