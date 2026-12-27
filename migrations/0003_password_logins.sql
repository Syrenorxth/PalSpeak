-- Đăng nhập bằng email và mật khẩu. Chỉ lưu mã băm; mật khẩu không bao giờ gửi lên máy chủ (xem src/lib/passwordKey.js).
-- Tài khoản tạo bằng email có users.google_sub = 'password:<email>', nên mỗi email chỉ đăng ký được một lần.
CREATE TABLE password_logins (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  salt TEXT NOT NULL,
  hash TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
