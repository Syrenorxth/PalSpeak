-- Đếm lỗi theo ngày. Không có mã tài khoản, địa chỉ mạng hay nội dung nào.
CREATE TABLE error_events (
  day TEXT NOT NULL,
  key TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, key)
);
