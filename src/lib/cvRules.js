// Phân tích CV và JD theo quy tắc, và đọc kết quả phân tích của AI. Không đụng tới trình duyệt nên máy chủ dùng chung được.
import { CAREERS, DEFAULT_CAREER } from '../data/content.js'
import { cleanList, cleanText, hasPhrase } from './text.js'

// ---------- Từ khóa kỹ năng dùng cho chế độ demo ----------
const SKILLS = {
  it: ['javascript', 'typescript', 'react', 'vue', 'angular', 'node.js', 'nodejs', 'java', 'spring', 'python', 'django', 'c#', '.net', 'php', 'laravel', 'sql', 'mysql', 'postgresql', 'mongodb', 'git', 'docker', 'aws', 'rest api', 'html', 'css', 'unit test', 'testing', 'flutter', 'kotlin', 'swift', 'linux', 'agile', 'scrum'],
  marketing: ['seo', 'content', 'facebook ads', 'google ads', 'tiktok', 'social media', 'copywriting', 'canva', 'photoshop', 'google analytics', 'email marketing', 'branding', 'kol', 'pr', 'sự kiện', 'event', 'nghiên cứu thị trường', 'market research', 'digital marketing'],
  finance: ['excel', 'kế toán', 'accounting', 'kiểm toán', 'audit', 'báo cáo tài chính', 'financial statement', 'thuế', 'tax', 'misa', 'sap', 'ifrs', 'vas', 'phân tích tài chính', 'financial analysis', 'power bi', 'acca', 'cfa', 'ngân sách', 'budget'],
  sales: ['bán hàng', 'sales', 'b2b', 'b2c', 'crm', 'đàm phán', 'negotiation', 'chăm sóc khách hàng', 'customer service', 'telesales', 'doanh số', 'kpi', 'lead', 'salesforce', 'tư vấn', 'thuyết trình', 'presentation']
}
const SOFT = ['tiếng anh', 'english', 'giao tiếp', 'communication', 'làm việc nhóm', 'teamwork', 'giải quyết vấn đề', 'problem solving', 'quản lý thời gian', 'time management']

const found = (text, list) => list.filter((w) => hasPhrase(text, w))

// Cùng một kỹ năng nhưng viết khác nhau giữa CV và JD (tiếng Việt / tiếng Anh, có hoặc không dấu chấm).
const SAME = [
  ['node.js', 'nodejs'], ['testing', 'unit test'], ['event', 'sự kiện'], ['market research', 'nghiên cứu thị trường'],
  ['accounting', 'kế toán'], ['audit', 'kiểm toán'], ['financial statement', 'báo cáo tài chính'], ['tax', 'thuế'],
  ['financial analysis', 'phân tích tài chính'], ['budget', 'ngân sách'], ['sales', 'bán hàng'], ['negotiation', 'đàm phán'],
  ['customer service', 'chăm sóc khách hàng'], ['presentation', 'thuyết trình'], ['english', 'tiếng anh'],
  ['communication', 'giao tiếp'], ['teamwork', 'làm việc nhóm'], ['problem solving', 'giải quyết vấn đề'], ['time management', 'quản lý thời gian']
]
const skillId = (w) => SAME.find((g) => g.includes(w))?.[0] || w
const uniqueSkills = (list) => list.filter((w, i) => list.findIndex((x) => skillId(x) === skillId(w)) === i)

function guessCareer(jd, cv, fallback) {
  const scores = CAREERS.map((c) => [c.id, found(jd, SKILLS[c.id]).length * 2 + found(cv, SKILLS[c.id]).length])
  const [id, n] = scores.sort((a, b) => b[1] - a[1])[0]
  return n > 0 ? id : fallback || DEFAULT_CAREER
}

function guessRole(jd) {
  const lines = jd.split('\n').map((l) => l.trim()).filter(Boolean)
  const labelled = lines.map((l) => l.match(/^(vị trí|chức danh|position|job title|tuyển dụng|tuyển)\s*[:\-–]?\s*(.{3,70})$/i)).find(Boolean)
  if (labelled) return labelled[2].replace(/[.:]$/, '').trim()
  // JD dán thành một đoạn liền: "Công ty X tuyển Fresher Frontend Developer. Mô tả: ..."
  const inline = jd.match(/(?:tuyển dụng|tuyển|is hiring|hiring|vị trí|position)\s*[:\-–]?\s*([^\n.,;:()]{3,60})/i)
  if (inline) return inline[1].trim()
  const first = lines.find((l) => !/^(công ty|company|mô tả|job description|jd)\b/i.test(l))
  const sentence = first?.split(/[.:;]/)[0].trim()
  return sentence && sentence.length <= 70 ? sentence : 'vị trí trong JD'
}

function guessCompany(jd) {
  const m = jd.match(/(?:công ty|company|tập đoàn|ngân hàng)\s*[:\-–]?\s*([^\n,.;()]{2,50})/i)
  // Bỏ phần "... tuyển ..." dính phía sau tên công ty
  return m ? m[1].split(/\s+(?:cần |đang )?(?:tuyển|is hiring|hiring|tìm kiếm)/i)[0].trim() : ''
}

function guessLevel(jd, fallback) {
  if (/\binterns?(hips?)?\b|thực tập/i.test(jd)) return 'Intern'
  if (/fresher|mới tốt nghiệp|fresh graduate/i.test(jd)) return 'Fresher'
  return fallback === 'Intern' ? 'Intern' : 'Fresher'
}

// Câu trong CV nói về dự án / kinh nghiệm, dùng làm chất liệu cho câu hỏi đào sâu.
function cvHighlight(cv) {
  // CV dán liền một đoạn thì tách theo câu; bỏ nhãn đầu câu như "Kinh nghiệm:"
  const line = cv.split(/\n|(?<=[.;])\s+/).map((l) => l.replace(/^[•\-–*\s]+/, '').trim())
    .find((l) => l.length >= 12 && /(dự án|project|thực tập|\binterns?(hips?)?\b|kinh nghiệm|câu lạc bộ|chiến dịch|campaign)/i.test(l))
  if (!line) return ''
  const text = line.replace(/^[^:]{2,25}:\s*/, '').replace(/[.;]$/, '')
  return text.length <= 120 ? text : text.slice(0, 120).replace(/[,\s][^,\s]*$/, '') + '…'
}

const INCIDENTS = {
  it: {
    vi: 'Ngay trước hạn bàn giao, tính năng bạn phụ trách bị lỗi trên môi trường thật. Bạn sẽ xử lý thế nào?',
    en: 'Right before a deadline, a feature you own breaks in production. How would you handle it?'
  },
  marketing: {
    vi: 'Sau tuần đầu, chiến dịch bạn phụ trách có kết quả thấp hơn nhiều so với kỳ vọng. Bạn sẽ làm gì?',
    en: 'After the first week, the campaign you run is performing far below target. What would you do?'
  },
  finance: {
    vi: 'Ngay trước hạn nộp, bạn phát hiện số liệu trên báo cáo lệch so với sổ sách. Bạn sẽ xử lý thế nào?',
    en: 'Just before a deadline, you find the report figures do not match the books. How would you handle it?'
  },
  sales: {
    vi: 'Một khách hàng lớn phàn nàn và dọa hủy hợp đồng vì giao hàng chậm. Bạn sẽ xử lý thế nào?',
    en: 'A key client complains and threatens to cancel because of a late delivery. How would you handle it?'
  }
}

const OUTLINE = {
  intro: 'Tên, chuyên ngành → kinh nghiệm hoặc dự án sát với JD nhất → vì sao bạn hợp với vị trí này.',
  project: 'Bối cảnh → nhiệm vụ của bạn → bạn đã làm gì → kết quả có số liệu, bài học.',
  skill: 'Định nghĩa ngắn → ví dụ bạn đã dùng trong dự án → khi nào nên dùng, so sánh với cách khác.',
  gap: 'Thừa nhận thẳng thắn → điều bạn đã có liên quan → kế hoạch học cụ thể, có mốc thời gian.',
  incident: 'Xác nhận và khoanh vùng vấn đề → tìm nguyên nhân → khắc phục hoặc đề xuất giải pháp → báo cáo, phòng tránh lặp lại.',
  fit: 'Điều bạn biết về công ty và vị trí → 2 điểm bạn đáp ứng JD, kèm bằng chứng → điều bạn muốn học thêm.'
}

// Phân tích không dùng AI: so khớp từ khóa kỹ năng giữa JD và CV rồi điền vào mẫu câu hỏi.
export function demoAnalyze({ cv, jd, fallbackCareer, fallbackLevel }) {
  const careerId = guessCareer(jd, cv, fallbackCareer)
  const role = guessRole(jd)
  const company = guessCompany(jd)
  const level = guessLevel(jd, fallbackLevel)
  const jdSkills = uniqueSkills([...found(jd, SKILLS[careerId]), ...found(jd, SOFT)])
  const cvSkills = uniqueSkills([...found(cv, SKILLS[careerId]), ...found(cv, SOFT)])
  const inCv = (s) => cvSkills.some((x) => skillId(x) === skillId(s))
  const matched = jdSkills.filter(inCv)
  const gaps = jdSkills.filter((s) => !inCv(s))
  // null = JD không có kỹ năng nào nhận ra được, không đủ thông tin để ước tính.
  const match = jdSkills.length ? Math.round((matched.length / jdSkills.length) * 100) : null
  const highlight = cvHighlight(cv)
  const skill = matched[0] || jdSkills[0]
  const gap = gaps[0]
  const at = { vi: company ? ` tại ${company}` : '', en: company ? ` at ${company}` : '' }
  const roleKw = role.toLowerCase().split(/\s+/).filter((w) => w.length > 2)

  const plan = [
    {
      kind: 'behavior',
      stage: 'Giới thiệu & lý do ứng tuyển',
      vi: `Bạn hãy giới thiệu ngắn gọn về bản thân và vì sao bạn ứng tuyển vị trí ${role}${at.vi}.`,
      en: `Please introduce yourself briefly and tell me why you are applying for the ${role} position${at.en}.`,
      kw: ['ngành', 'học', 'dự án', 'kinh nghiệm', 'kỹ năng', 'major', 'project', 'experience', 'skill', ...roleKw],
      outline: OUTLINE.intro
    },
    {
      kind: 'behavior',
      stage: 'Kinh nghiệm trong CV',
      vi: highlight
        ? `Trong CV bạn có ghi "${highlight}". Bạn hãy kể rõ vai trò của mình và kết quả đạt được.`
        : 'Hãy kể về dự án hoặc kinh nghiệm trong CV liên quan nhất đến vị trí này: bạn làm gì và kết quả ra sao?',
      en: highlight
        ? `Your CV mentions "${highlight}". Tell me about your role and the results you achieved.`
        : 'Tell me about the project or experience in your CV that is most relevant to this role: what did you do and what was the result?',
      kw: ['vai trò', 'phụ trách', 'kết quả', 'nhóm', 'role', 'result', 'team', 'responsible', ...matched.slice(0, 4)],
      outline: OUTLINE.project
    },
    {
      kind: 'tech',
      stage: 'Kỹ năng JD yêu cầu',
      vi: skill
        ? `JD yêu cầu ${skill}. Bạn đã sử dụng ${skill} như thế nào? Hãy cho một ví dụ cụ thể.`
        : 'Kỹ năng chuyên môn nào trong JD bạn tự tin nhất? Hãy cho một ví dụ bạn đã áp dụng nó.',
      en: skill
        ? `The JD asks for ${skill}. How have you used ${skill}? Please give a concrete example.`
        : 'Which technical skill in the JD are you most confident in? Give an example of how you applied it.',
      kw: [...(skill ? [skill] : []), 'ví dụ', 'dự án', 'so với', 'example', 'project', 'compared'],
      outline: OUTLINE.skill
    },
    {
      kind: 'behavior',
      stage: 'Khoảng trống so với JD',
      vi: gap
        ? `Vị trí này cần ${gap} nhưng CV của bạn chưa thể hiện rõ. Bạn sẽ bù đắp phần này thế nào?`
        : 'So với JD, đâu là điểm bạn còn yếu nhất và bạn đang cải thiện nó ra sao?',
      en: gap
        ? `This role needs ${gap}, but your CV does not show it clearly. How would you close that gap?`
        : 'Compared with the JD, what is your weakest point and how are you improving it?',
      kw: [...(gap ? [gap] : []), 'học', 'kế hoạch', 'khóa học', 'tháng', 'learn', 'plan', 'course', 'month', 'improve'],
      outline: OUTLINE.gap
    },
    {
      kind: 'incident',
      stage: 'Tình huống trong công việc',
      ...INCIDENTS[careerId],
      kw: ['xác nhận', 'nguyên nhân', 'khắc phục', 'báo cáo', 'ưu tiên', 'confirm', 'cause', 'fix', 'report', 'priority'],
      outline: OUTLINE.incident
    },
    {
      kind: 'behavior',
      stage: 'Mức độ phù hợp',
      vi: `Vì sao bạn nghĩ mình phù hợp với ${company || 'công ty'} hơn những ứng viên khác?`,
      en: `Why do you think you are a better fit for ${company || 'our company'} than other candidates?`,
      kw: ['phù hợp', 'đáp ứng', 'kinh nghiệm', 'mục tiêu', 'fit', 'experience', 'goal', ...matched.slice(0, 3)],
      outline: OUTLINE.fit
    }
  ]

  return {
    role,
    company,
    careerId,
    level,
    match,
    strengths: matched.length ? matched.map((s) => `CV có thể hiện ${s}, đúng yêu cầu của JD`) : ['Chưa thấy kỹ năng nào trong CV trùng khớp rõ với JD'],
    gaps: gaps.length ? gaps.map((s) => `JD cần ${s} nhưng CV chưa nhắc tới`) : [jdSkills.length ? 'Không thấy kỹ năng nào JD yêu cầu mà CV còn thiếu' : 'Chưa nhận ra kỹ năng cụ thể nào trong JD để đối chiếu'],
    summary: jdSkills.length ? `${role}${at.vi}: CV đáp ứng ${matched.length}/${jdSkills.length} kỹ năng nhận ra trong JD.` : `${role}${at.vi}: chưa đủ thông tin để so sánh CV với JD.`,
    jdSummary: `Vị trí ${role}${at.vi}, cấp độ ${level}. Kỹ năng yêu cầu: ${jdSkills.join(', ') || 'không nhận ra'}.`,
    cvSummary: `Kỹ năng thể hiện trong CV: ${cvSkills.join(', ') || 'không nhận ra'}.${highlight ? ` Nổi bật: ${highlight}.` : ''}`,
    plan,
    mode: 'demo'
  }
}

// ---------- Đọc kết quả phân tích của AI: không tin kiểu dữ liệu của bất kỳ trường nào ----------
const KINDS = ['behavior', 'tech', 'incident']
export const MIN_QUESTIONS = 3
export const MAX_QUESTIONS = 8

// AI đôi khi hiểu "role" là vai của người phỏng vấn, hoặc chép lại chữ trong mẫu: coi như bỏ trống.
const NOT_A_JOB = /^(?:job )?(?:interview(?:er|ee)?|candidate|người phỏng vấn|phỏng vấn|ứng viên|tên vị trí trong jd|[\s.…]*)$/i
const NOT_A_COMPANY = /^(?:tên công ty trong jd|[\s.…]*)$/i
const nameOf = (value, wrong) => { const s = cleanText(value).slice(0, 120); return wrong.test(s) ? '' : s }

export function cleanQuestion(q) {
  const vi = cleanText(q?.vi).slice(0, 600)
  const en = cleanText(q?.en).slice(0, 600)
  if (!vi || !en) return null
  const model = { vi: cleanText(q.model_vi ?? q.model?.vi).slice(0, 2000), en: cleanText(q.model_en ?? q.model?.en).slice(0, 2000) }
  return {
    kind: KINDS.includes(q.kind) ? q.kind : 'behavior',
    stage: cleanText(q.stage).slice(0, 80) || 'Câu hỏi',
    vi,
    en,
    kw: cleanList(q.kw, 12).map((k) => k.toLowerCase().slice(0, 60)),
    outline: cleanText(q.outline).slice(0, 600),
    model: model.vi || model.en ? model : undefined
  }
}

// Trả về null khi AI không soạn đủ câu hỏi. Trường nào AI bỏ trống thì đoán bằng quy tắc.
export function cleanAnalysis(data, { cv, jd, fallbackCareer, fallbackLevel }) {
  const plan = (Array.isArray(data?.questions) ? data.questions : []).map(cleanQuestion).filter(Boolean).slice(0, MAX_QUESTIONS)
  if (plan.length < MIN_QUESTIONS) return null
  const match = parseFloat(data.match)
  return {
    role: nameOf(data.role, NOT_A_JOB) || guessRole(jd),
    company: nameOf(data.company, NOT_A_COMPANY),
    careerId: CAREERS.some((c) => c.id === data.career) ? data.career : guessCareer(jd, cv, fallbackCareer),
    level: data.level === 'Intern' || data.level === 'Fresher' ? data.level : guessLevel(jd, fallbackLevel),
    match: Number.isFinite(match) ? Math.max(0, Math.min(100, Math.round(match))) : null,
    strengths: cleanList(data.strengths, 5),
    gaps: cleanList(data.gaps, 5),
    summary: cleanText(data.summary),
    jdSummary: cleanText(data.jd_summary).slice(0, 1500),
    cvSummary: cleanText(data.cv_summary).slice(0, 1500),
    plan
  }
}
