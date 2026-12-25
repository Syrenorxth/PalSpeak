// Nhãn của ba cách chấm. Chỉ "ai" là AI thật; hai cách còn lại luôn phải ghi là điểm ước tính.
import { AI_SIMULATED } from './aiClient.js'

export const MODES = {
  ai: { name: 'AI thật', icon: 'sparkles', scoring: 'Chấm bằng AI thật' },
  simulated: { name: 'AI mô phỏng', icon: 'zap', scoring: 'AI mô phỏng, điểm ước tính' },
  demo: { name: 'Demo', icon: 'zap', scoring: 'Chấm theo quy tắc, điểm ước tính (demo)' }
}
export const modeOf = (mode) => MODES[mode] || MODES.demo
export const isEstimate = (mode) => mode !== 'ai'

// Nhãn của chế độ AI mà máy chủ này đang dùng, trước khi có câu trả lời đầu tiên từ máy chủ.
export const AI_MODE = AI_SIMULATED ? MODES.simulated : MODES.ai
