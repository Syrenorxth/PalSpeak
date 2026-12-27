// So sánh điểm của app với điểm do người chấm. Cách dùng: scoring/README.md
//   npm run scoring -- --sheet        tạo phiếu chấm trống
//   npm run scoring                   chấm bằng quy tắc (demo) rồi so với phiếu trong scoring/ratings/
//   npm run scoring -- --ai           chấm bằng AI cấu hình trong .env (có tính phí nếu là AI thật)
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { CRITERIA, SCORING_VERSION } from '../src/data/rubric.js'
import { averageOf, scoreAnswer } from '../src/lib/scoring.js'
import { evaluateAnswers } from '../functions/api/interview/evaluate.js'
import { createProvider } from '../functions/_lib/provider.js'
import { COMPANIES, PERSONAS, careerById } from '../src/data/content.js'
import { SAMPLES } from '../scoring/samples.js'
import { questionOf } from '../scoring/questions.js'
import { TARGET, compareScores, ratingSheet, readRatings } from '../scoring/compare.js'

const folder = fileURLToPath(new URL('../scoring/', import.meta.url))
const args = process.argv.slice(2)

if (args.includes('--sheet')) {
  writeFileSync(`${folder}phieu-cham.csv`, ratingSheet(SAMPLES))
  console.log(`Đã tạo scoring/phieu-cham.csv với ${SAMPLES.length} câu. Gửi cho từng người chấm rồi lưu bản đã điền vào scoring/ratings/.`)
  process.exit()
}

async function aiScores() {
  try { process.loadEnvFile() } catch { /* không có .env */ }
  let provider
  try {
    provider = createProvider(process.env)
  } catch (e) {
    console.log(`${e.message} Điền key vào file .env, hoặc đặt AI_PROVIDER=simulated để thử công cụ mà không cần key.`)
    process.exit(1)
  }
  if (provider.simulated) console.log('CHÚ Ý: AI_PROVIDER=simulated, đây KHÔNG phải điểm của AI thật.')
  const out = {}
  const one = async (s) => {
    // Mỗi câu là một buổi riêng, đi qua đúng lời nhắc, bước kiểm tra và trần điểm của app.
    const company = COMPANIES.find((c) => c.career === s.career)
    const setup = {
      persona: PERSONAS.hr, language: s.language, position: 'Intern', company, career: careerById(s.career),
      topic: { name: 'Bộ câu mẫu', goal: 'Kiểm tra cách chấm' }, plan: [questionOf(s.question)]
    }
    const turns = [{ who: 'interviewer', q: 0, text: setup.plan[0][s.language] }, { who: 'candidate', q: 0, text: s.text }]
    try {
      const { results } = await evaluateAnswers({ setup, turns, provider })
      out[s.id] = results[0]
      process.stdout.write('.')
    } catch (e) {
      console.log(`\n${s.id}: ${e.message}`)
      if (e.code === 'config') process.exit(1)
    }
  }
  for (let i = 0; i < SAMPLES.length; i += 4) await Promise.all(SAMPLES.slice(i, i + 4).map(one)) // 4 câu một lúc
  console.log()
  return { name: provider.simulated ? 'AI mô phỏng' : 'AI thật', scores: out }
}

const demoScores = () => ({
  name: 'quy tắc (demo)',
  scores: Object.fromEntries(SAMPLES.map((s) => [s.id, scoreAnswer(questionOf(s.question), s.text, false, s.language)]))
})

const { name, scores } = args.includes('--ai') ? await aiScores() : demoScores()
console.log(`\nĐiểm của app: ${name}, phiên bản chấm ${SCORING_VERSION}`)
console.log('Trung bình theo loại câu MẪU (loại là ý định khi viết, không phải điểm người chấm):')
for (const type of new Set(SAMPLES.map((s) => s.type))) {
  const list = SAMPLES.filter((s) => s.type === type && scores[s.id]).map((s) => averageOf(scores[s.id]))
  if (list.length) console.log(`  ${type.padEnd(13)} thấp nhất ${Math.min(...list).toFixed(1)}  trung bình ${(list.reduce((a, b) => a + b, 0) / list.length).toFixed(1)}  cao nhất ${Math.max(...list).toFixed(1)}`)
}

const raters = []
for (const file of readdirSync(`${folder}ratings`).filter((f) => f.endsWith('.csv'))) {
  const { ratings, problems } = readRatings(readFileSync(`${folder}ratings/${file}`, 'utf8'), SAMPLES)
  console.log(`\n${file}: ${Object.keys(ratings).length}/${SAMPLES.length} câu đã chấm`)
  problems.forEach((p) => console.log(`  ! ${p}`))
  if (Object.keys(ratings).length) raters.push(ratings)
}

if (!raters.length) {
  console.log('\nChưa có điểm do người chấm trong scoring/ratings/, nên CHƯA kiểm tra được mức khớp với con người.')
} else {
  const r = compareScores(SAMPLES, raters, scores)
  console.log('\nmã    người  app   chênh')
  r.rows.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).forEach((x) => console.log(`${x.id}   ${x.human.toFixed(1).padStart(4)}  ${x.app.toFixed(1).padStart(4)}  ${x.diff >= 0 ? '+' : ''}${x.diff.toFixed(1)}${Math.abs(x.diff) > TARGET.within ? '  <-- lệch nhiều' : ''}`))
  console.log(`\n${r.within}/${r.rows.length} câu lệch không quá ${TARGET.within} điểm (${Math.round(r.share * 100)}%). Mục tiêu: ít nhất ${TARGET.share * 100}% của cả ${SAMPLES.length} câu.`)
  console.log(r.passed ? 'ĐẠT' : r.complete ? 'CHƯA ĐẠT' : 'CHƯA ĐỦ: còn câu chưa có người chấm hoặc chưa có điểm của app.')
}
console.log(`Tiêu chí: ${CRITERIA.map((c) => `${c.label} (trọng số ${c.weight})`).join(', ')}`)
