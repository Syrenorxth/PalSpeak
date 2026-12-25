# Triển khai và vận hành PalSpeak

Không có bước nào dưới đây là bắt buộc để chạy bản demo. Chỉ làm khi muốn bật tài khoản thật.

## 1. Bật tài khoản Google và cơ sở dữ liệu

1. Tạo cơ sở dữ liệu: `npx wrangler d1 create palspeak`. Nên tạo riêng một cái cho bản xem trước (preview) và một cái cho bản chính.
2. Chép `wrangler.example.toml` thành `wrangler.toml`, điền `database_id`, rồi tạo bảng: `npx wrangler d1 migrations apply palspeak --remote`.
   Đọc kỹ cảnh báo ở đầu file mẫu: có `wrangler.toml` thì Cloudflare lấy cấu hình từ file, không lấy từ dashboard nữa.
   Muốn tiếp tục cấu hình trên dashboard thì chỉ dùng file này trên máy, đừng đưa lên GitHub, và gắn D1 tại **Settings → Bindings** với tên `DB`.
3. Tạo OAuth client loại **Web application** tại console.cloud.google.com → **APIs & Services → Credentials**. Mục *Authorized redirect URIs* điền đúng
   `https://<tên miền>/api/auth/callback` (mỗi tên miền một dòng).
4. Đặt trên Cloudflare Pages: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (loại **Secret**), `ACCOUNTS_ENABLED=true`, rồi triển khai lại.

Khi đã bật tài khoản, người đăng nhập dùng AI theo hạn mức riêng và không cần mã truy cập. `AI_ACCESS_CODE` chỉ còn cần nếu muốn cho tài khoản demo dùng AI.

**Chạy thử trên máy, không cần Google:** đặt trong `.env` hai dòng `AUTH_PROVIDER=simulated` và `LOCAL_DB=.wrangler/palspeak.sqlite` (tạo sẵn thư mục `.wrangler`), cần Node 22.13 trở lên.
Kiểu đăng nhập này bị khóa trên máy chủ thật.

## 2. Sao lưu và khôi phục

| Việc | Lệnh |
|---|---|
| Sao lưu ra file | `npx wrangler d1 export palspeak --remote --output=backup.sql` |
| Khôi phục vào cơ sở dữ liệu **mới, trống** | `npx wrangler d1 execute palspeak-moi --remote --file=backup.sql`, rồi đổi binding `DB` sang nó |
| Quay lại một thời điểm (7 ngày gói Free, 30 ngày gói Paid) | `npx wrangler d1 time-travel restore palspeak --timestamp=<thời điểm>` |

File sao lưu chứa câu trả lời của sinh viên: không đưa lên GitHub, không gửi qua chat, xóa khi dùng xong.
Đã diễn tập ngày 25/12/2026 trên D1 cục bộ: xuất, khôi phục sang cơ sở dữ liệu trống, so sánh trùng khớp. **Chưa diễn tập trên Cloudflare thật.**
Khôi phục bản cũ có thể làm sống lại tài khoản đã xóa; sau khi khôi phục phải xóa lại những tài khoản đó.

## 3. Phát hành và quay lui

1. Triển khai bản xem trước → thử đăng nhập, luyện một buổi, xem lại lịch sử.
2. Sao lưu, chạy `d1 migrations apply ... --remote`, rồi mới triển khai bản chính. Migration chỉ được **thêm** bảng hoặc cột để bản cũ vẫn chạy được.
3. Hỏng thì chọn bản triển khai trước trên Cloudflare Pages → **Rollback**. Không cần quay lui cơ sở dữ liệu.
