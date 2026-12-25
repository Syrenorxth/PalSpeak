// Tiêu chí và ngưỡng chấm điểm, dùng chung cho chế độ demo, AI và công cụ so sánh với người chấm.
// Muốn chỉnh cách chấm thì sửa ở đây, tăng SCORING_VERSION, rồi chạy "npm test" và "npm run scoring".

// Mỗi buổi lưu số này cùng kết quả. Điểm của hai phiên bản khác nhau không được đem so sánh với nhau.
// 1: các buổi trước Phase 2 (không ghi số). 2: quy tắc và lời nhắc của Phase 2.
export const SCORING_VERSION = 2

// weight: trọng số khi tính điểm trung bình. ai: mô tả gửi cho AI chấm.
export const CRITERIA = [
  { id: 'relevance', label: 'Relevance', hint: 'Đúng trọng tâm câu hỏi', weight: 1, ai: 'đúng trọng tâm câu hỏi, có nội dung cụ thể' },
  { id: 'clarity', label: 'Clarity', hint: 'Diễn đạt rõ ràng, độ dài hợp lý', weight: 1, ai: 'diễn đạt rõ ràng, độ dài hợp lý' },
  {
    id: 'structure', label: 'Structure', hint: 'Có cấu trúc (STAR / định nghĩa → ví dụ → so sánh / xử lý sự cố)', weight: 1,
    ai: 'có cấu trúc (STAR với câu hành vi; định nghĩa → ví dụ → so sánh với câu kiến thức; khoanh vùng → tìm nguyên nhân → khắc phục → báo cáo với câu xử lý sự cố hoặc tình huống khó)'
  }
]

// Mốc điểm mô tả cho AI chấm.
export const BANDS = [
  ['9–10', 'xuất sắc: đúng trọng tâm, cụ thể, có kết quả rõ ràng'],
  ['7–8', 'tốt: đủ ý chính, còn thiếu một vài chi tiết'],
  ['5–6', 'trung bình: đúng hướng nhưng chung chung'],
  ['3–4', 'yếu: sơ sài hoặc chỉ liên quan một phần'],
  ['1–2', 'lạc đề, vô nghĩa, nhồi từ khóa hoặc không trả lời câu hỏi']
]

// Trần điểm từng tiêu chí khi câu trả lời không hợp lệ (trung bình luôn dưới 5).
export const CAPS = {
  offTopic: { relevance: 2, clarity: 5, structure: 5 },
  nonsense: { relevance: 2, clarity: 3, structure: 3 }
}

// Ngưỡng của bộ chấm theo quy tắc (chế độ demo).
export const RULES = {
  tooShort: 12, // số từ: gần như chưa trả lời
  short: 25,
  brief: 40,
  long: 220,
  longSentence: 35,
  offTopicEvidence: 1.25, // tổng độ đặc trưng của các từ thuộc chủ đề câu hỏi
  offTopicShare: 0.08, // tỷ lệ từ thuộc chủ đề trong câu trả lời
  // Câu hỏi tạo từ CV/JD: dùng thêm từ xuất hiện ở ít nhất sharedBy câu hỏi trong ngân hàng, nên cần tỷ lệ cao hơn.
  custom: { en: { sharedBy: 3, offTopicShare: 0.22 }, vi: { sharedBy: 2, offTopicShare: 0.065 } },
  fullEvidence: { en: 8, vi: 14 }, // mức bằng chứng cho điểm Relevance tối đa
  repeatedPairs: 0.6, // tỷ lệ cặp từ không lặp lại, thấp hơn là lặp đi lặp lại
  keywordDensity: 0.45, // tỷ lệ từ khóa trong câu trả lời, cao hơn là liệt kê từ khóa
  functionWords: { en: 0.3, vi: 0.2 } // câu nói thật luôn có đủ từ nối, đại từ, giới từ
}
