// Phỏng vấn theo CV và JD: đọc file, cho AI quét rồi lập danh sách câu hỏi riêng cho buổi phỏng vấn.
// Kết quả (plan) có cùng dạng với buildPlan() nên dùng lại được người phỏng vấn AI và chế độ demo.
// Quy tắc so khớp và cách đọc kết quả của AI nằm trong cvRules.js; lời nhắc AI nằm ở máy chủ (functions/api/cv/analyze.js).
import { AI_ENABLED, postApi } from './aiClient.js'
import { cleanAnalysis, demoAnalyze } from './cvRules.js'

export const ACCEPT = '.pdf,.docx,.txt,.md'
export const MAX_FILE_MB = 5
export const MIN_CHARS = 80
const MAX_CHARS = 6000 // phần gửi cho AI, đủ cho một CV và một JD thông thường

const tidy = (t) => t.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim()

// Thư viện đọc PDF và Word đi kèm app, chỉ tải khi người dùng mở file.
const loadFailed = () => { throw new Error('Không tải được bộ đọc file. Kiểm tra kết nối mạng hoặc dán nội dung vào ô bên dưới.') }

async function readPdf(file) {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.min.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')
  ]).catch(loadFailed)
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
  const pages = []
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent()
    // Xuống dòng khi pdf.js báo hết dòng để giữ bố cục mục trong CV.
    pages.push(content.items.map((it) => it.str + (it.hasEOL ? '\n' : '')).join(''))
  }
  return pages.join('\n')
}

async function readDocx(file) {
  const mammoth = await import('mammoth').catch(loadFailed)
  const { value } = await (mammoth.default || mammoth).extractRawText({ arrayBuffer: await file.arrayBuffer() })
  return value
}

export async function readFileText(file) {
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`File lớn hơn ${MAX_FILE_MB} MB.`)
  const name = file.name.toLowerCase()
  const isPdf = name.endsWith('.pdf')
  const isDocx = name.endsWith('.docx')
  if (!isPdf && !isDocx && !name.endsWith('.txt') && !name.endsWith('.md')) throw new Error('Chỉ hỗ trợ file PDF, Word (.docx) hoặc văn bản (.txt).')
  let text
  try {
    text = isPdf ? await readPdf(file) : isDocx ? await readDocx(file) : await file.text()
  } catch (e) {
    if (e.message.startsWith('Không tải được')) throw e
    throw new Error('File bị lỗi hoặc không đúng định dạng. Hãy xuất lại file hoặc dán nội dung vào ô bên dưới.')
  }
  text = tidy(text)
  if (!text) throw new Error('Không đọc được chữ trong file (có thể là ảnh scan). Hãy dán nội dung vào ô bên dưới.')
  if (text.length < MIN_CHARS) throw new Error(`Nội dung file quá ngắn (cần ít nhất ${MIN_CHARS} ký tự).`)
  return text
}

// Trả về kết quả phân tích; nếu AI lỗi thì dùng cách so khớp từ khóa và báo lại lý do.
export async function analyzeCvJd({ cv, jd, useAi = AI_ENABLED, fallbackCareer, fallbackLevel }) {
  const input = { cv: tidy(cv), jd: tidy(jd), fallbackCareer, fallbackLevel }
  let analysis
  let warning = ''
  let code
  if (useAi) {
    try {
      const data = await postApi('cv/analyze', { cv: input.cv.slice(0, MAX_CHARS), jd: input.jd.slice(0, MAX_CHARS) })
      analysis = cleanAnalysis(data.analysis, input)
      if (!analysis) throw new Error('AI không soạn đủ câu hỏi.')
      analysis.mode = data.simulated ? 'simulated' : 'ai'
    } catch (e) {
      code = e.code
      warning = `AI chưa phân tích được (${e.message}). Đã chuyển sang phân tích theo từ khóa.`
    }
  }
  if (!analysis) {
    await new Promise((r) => setTimeout(r, 900))
    analysis = demoAnalyze(input)
  }
  // Đoạn trích gửi kèm cho người phỏng vấn AI để hỏi đào sâu đúng chi tiết.
  analysis.cvText = input.cv.slice(0, 2500)
  analysis.jdText = input.jd.slice(0, 2500)
  return { analysis, warning, code }
}
