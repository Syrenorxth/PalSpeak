-- Tài khoản, buổi luyện và lớp học. Thời gian là mili giây UTC. Mọi bảng có user_id đều tự xóa theo tài khoản.
CREATE TABLE schools (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Chỉ nhóm PalSpeak thêm dòng vào đây (scripts/school.js). Email Google đã xác minh trùng thì có quyền nhà trường;
-- xóa dòng là mất quyền ngay ở yêu cầu kế tiếp.
CREATE TABLE school_staff (
  email TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  profile TEXT NOT NULL DEFAULT '{}',
  lessons TEXT NOT NULL DEFAULT '{}',
  badges TEXT NOT NULL DEFAULT '{}',
  started INTEGER NOT NULL DEFAULT 0,
  onboarded INTEGER NOT NULL DEFAULT 0,
  terms_version INTEGER NOT NULL DEFAULT 0,
  import_done INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- Chỉ lưu mã băm của phiên đăng nhập, nên đọc được bảng này cũng không đăng nhập được.
CREATE TABLE auth_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX auth_sessions_user ON auth_sessions(user_id);

CREATE TABLE classes (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  code TEXT NOT NULL UNIQUE,
  code_expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX classes_school ON classes(school_id);

-- Mỗi sinh viên thuộc tối đa một lớp. joined_at là thời điểm đồng ý chia sẻ số liệu với nhà trường.
CREATE TABLE class_members (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL,
  started_before INTEGER NOT NULL DEFAULT 0 -- số buổi đã bắt đầu trước khi vào lớp, không tính vào báo cáo
);
CREATE INDEX class_members_class ON class_members(class_id);

-- Số liệu của từng buổi. Phần chữ (câu trả lời, CV) nằm riêng ở bảng answers để báo cáo nhà trường không bao giờ chạm tới.
CREATE TABLE practice_sessions (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('interview', 'cv', 'speaking')),
  created_at INTEGER NOT NULL,
  company_id TEXT,
  topic_id INTEGER,
  mode TEXT NOT NULL CHECK (mode IN ('demo', 'simulated', 'ai')),
  avg REAL,
  relevance REAL,
  clarity REAL,
  structure REAL,
  earned INTEGER NOT NULL DEFAULT 0,
  answered INTEGER NOT NULL DEFAULT 1,
  imported INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL,
  survey TEXT,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX practice_sessions_time ON practice_sessions(user_id, created_at);

CREATE TABLE answers (
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (user_id, session_id),
  FOREIGN KEY (user_id, session_id) REFERENCES practice_sessions(user_id, id) ON DELETE CASCADE
);

-- Nhật ký đồng ý: mỗi lần đồng ý hoặc rút lại là một dòng mới.
CREATE TABLE consents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('terms', 'voice', 'pronunciation', 'school')),
  version INTEGER NOT NULL,
  granted INTEGER NOT NULL,
  detail TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX consents_user ON consents(user_id);

CREATE TABLE ai_usage (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  amount INTEGER NOT NULL,
  PRIMARY KEY (user_id, day, kind)
);

-- Biên nhận của kết quả do AI chấm: chỉ là mã băm, để máy chủ biết điểm gửi lại đúng là điểm nó đã chấm.
CREATE TABLE ai_receipts (
  hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX ai_receipts_user ON ai_receipts(user_id);

CREATE TABLE IF NOT EXISTS ai_rate_limits (id TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL);
