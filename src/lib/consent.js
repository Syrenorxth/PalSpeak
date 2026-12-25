// Đồng ý ghi âm, hỏi riêng cho từng mục đích vì bản ghi được gửi tới hai dịch vụ khác nhau.
// Từ chối thì mọi phần khác vẫn dùng được. Tăng version khi đổi nơi nhận hoặc cách dùng bản ghi âm, để hỏi lại.
import { storage } from '../services/storage.js'

export const CONSENTS = {
  voice: { key: 'palspeak:voice-consent', version: 1 }, // nhận diện giọng nói: Cloudflare Workers AI
  pronunciation: { key: 'palspeak:pronunciation-consent', version: 1 } // chấm phát âm: Microsoft Azure
}
export const hasConsent = (kind) => storage.get(CONSENTS[kind].key, 0) === CONSENTS[kind].version
export const setConsent = (kind, yes) => (yes ? storage.set(CONSENTS[kind].key, CONSENTS[kind].version) : storage.remove(CONSENTS[kind].key))
