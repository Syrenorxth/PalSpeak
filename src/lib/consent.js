// Đồng ý ghi âm: chỉ cần khi âm thanh được gửi lên máy chủ. Từ chối thì mọi phần khác vẫn dùng được bằng cách gõ.
import { storage } from '../services/storage.js'

const KEY = 'palspeak:voice-consent'
export const VOICE_CONSENT_VERSION = 1 // tăng khi đổi nơi nhận hoặc cách dùng bản ghi âm, để hỏi lại
export const hasVoiceConsent = () => storage.get(KEY, 0) === VOICE_CONSENT_VERSION
export const setVoiceConsent = (yes) => (yes ? storage.set(KEY, VOICE_CONSENT_VERSION) : storage.remove(KEY))
