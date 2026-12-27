// Biến mật khẩu thành khóa 256 bit ngay trên thiết bị; chỉ khóa này được gửi đi, máy chủ không bao giờ thấy mật khẩu.
// Phần băm chậm nằm ở đây vì Cloudflare gói miễn phí chỉ cho máy chủ khoảng 10 ms xử lý mỗi yêu cầu. Máy chủ băm thêm
// một lần với muối ngẫu nhiên, nên lộ cơ sở dữ liệu thì mỗi lần đoán mật khẩu vẫn phải chạy lại đủ số vòng dưới đây.
// ĐỔI hằng số nào ở đây cũng làm mọi mật khẩu cũ không dùng được nữa.
const ROUNDS = 600_000

export const MIN_PASSWORD = 8
export const cleanEmail = (email) => email.trim().toLowerCase()

export async function passwordKey(email, password) {
  const bytes = (text) => new TextEncoder().encode(text)
  const base = await crypto.subtle.importKey('raw', bytes(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(`palspeak:${cleanEmail(email)}`), iterations: ROUNDS }, base, 256)
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
