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

### Chấm phát âm (tùy chọn)

Tạo tài nguyên **Speech** trên Azure (gói F0 miễn phí trước), đặt `AZURE_SPEECH_KEY` (Secret), `AZURE_SPEECH_RESOURCE`, `PRONUNCIATION_ENABLED=true`.
Trước khi cho sinh viên dùng: nhờ ít nhất 5 người Việt đọc mỗi câu hai lần, một lần rõ và một lần cố ý sai, kiểm tra bản rõ luôn có điểm cao hơn. **Việc này chưa làm.**
Chi phí mỗi sinh viên: `SELECT user_id, SUM(amount) FROM ai_usage WHERE kind = 'assess' GROUP BY user_id` cho ra số giây, nhân với đơn giá trên trang của Azure.

## 2. Duyệt nhà trường

Không ai tự đăng ký được tài khoản nhà trường. Khi đã xác minh người phụ trách (ví dụ gọi lại số điện thoại công khai của trường):

1. `node scripts/school.js add "Đại học ABC" phutrach@abc.edu.vn > duyet.sql`, mở file xem lại.
2. `npx wrangler d1 execute palspeak --remote --file=duyet.sql`.
3. Người đó đăng nhập bằng đúng tài khoản Google có email trên. Thu hồi: `node scripts/school.js remove <email>`, có hiệu lực ngay.

Nhà trường tạo lớp, gửi mã cho sinh viên (mã hết hạn sau 60 ngày, đổi được bất cứ lúc nào). Sinh viên nhập mã trong **Hồ sơ & cài đặt** và phải bấm đồng ý.
Số liệu chỉ tính từ lúc vào lớp. Chỉ số chung và khảo sát bị ẩn khi có dưới 5 sinh viên.
Lưu ý: bảng sinh viên hiện tên và điểm từng người (đã nói rõ khi xin đồng ý), nên lớp rất nhỏ vẫn nhận ra được từng em.

## 3. Sao lưu và khôi phục

| Việc | Lệnh |
|---|---|
| Sao lưu ra file | `npx wrangler d1 export palspeak --remote --output=backup.sql` |
| Khôi phục vào cơ sở dữ liệu **mới, trống** | `npx wrangler d1 execute palspeak-moi --remote --file=backup.sql`, rồi đổi binding `DB` sang nó |
| Quay lại một thời điểm (7 ngày gói Free, 30 ngày gói Paid) | `npx wrangler d1 time-travel restore palspeak --timestamp=<thời điểm>` |

File sao lưu chứa câu trả lời của sinh viên: không đưa lên GitHub, không gửi qua chat, xóa khi dùng xong.
Đã diễn tập ngày 25/12/2026 trên D1 cục bộ: xuất, khôi phục sang cơ sở dữ liệu trống, so sánh trùng khớp. **Chưa diễn tập trên Cloudflare thật.**
Khôi phục bản cũ có thể làm sống lại tài khoản đã xóa; sau khi khôi phục phải xóa lại những tài khoản đó.

## 4. Phát hành và quay lui

1. Triển khai bản xem trước → thử đăng nhập, luyện một buổi, xem lại lịch sử.
2. Sao lưu, chạy `d1 migrations apply ... --remote`, rồi mới triển khai bản chính. Migration chỉ được **thêm** bảng hoặc cột để bản cũ vẫn chạy được.
3. Hỏng thì chọn bản triển khai trước trên Cloudflare Pages → **Rollback**. Không cần quay lui cơ sở dữ liệu.
