import { QUESTIONS, SITUATION_CHANGES } from '../src/data/content.js'

// Câu hỏi có sẵn theo mã (b1, t1, sc1...), cùng dạng với câu hỏi trong một buổi phỏng vấn.
export function questionOf(id) {
  const situation = SITUATION_CHANGES.find((q) => q.id === id)
  return situation ? { ...situation, kind: 'situation' } : { ...QUESTIONS[id], id }
}
