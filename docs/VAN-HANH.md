# Triển khai và vận hành PalSpeak

Không có bước nào dưới đây là bắt buộc để chạy bản demo. Chỉ làm khi muốn bật tài khoản thật.

## 1. Bật tài khoản (email, Google) và cơ sở dữ liệu

1. Tạo cơ sở dữ liệu: `npx wrangler d1 create palspeak`. Nên tạo riêng một cái cho bản xem trước (preview) và một cái cho bản chính.
2. Chép `wrangler.example.toml` thành `wrangler.toml`, điền `database_id`, rồi tạo bảng: `npx wrangler d1 migrations apply palspeak --remote`.
   **Lỗi 7403 hoặc "You are logged in with an API Token":** Wrangler đang tự lấy token AI trong `.env`, token đó không có quyền D1. Chạy `npx wrangler login` một lần ở thư mục khác,
   tạo một file rỗng `empty.env` ngoài dự án, rồi thêm `--env-file <đường dẫn tới empty.env>` vào mọi lệnh `wrangler d1`.
   Kiểm tra: `/api/health` phải trả `"database":"on"`. Nếu là `error`, xem dòng `Kiểm tra D1 lỗi` trong log của Pages.
   Đọc kỹ cảnh báo ở đầu file mẫu: có `wrangler.toml` thì Cloudflare lấy cấu hình từ file, không lấy từ dashboard nữa.
   Muốn tiếp tục cấu hình trên dashboard thì chỉ dùng file này trên máy, không đưa lên GitHub (`.gitignore` đã chặn), và gắn D1 tại **Settings → Bindings** với tên `DB`.
3. Tạo OAuth client loại **Web application** tại console.cloud.google.com → **APIs & Services → Credentials**. Mục *Authorized redirect URIs* điền đúng
   `https://<tên miền>/api/auth/callback` (mỗi tên miền một dòng).
4. Đặt trên Cloudflare Pages: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (loại **Secret**), `ACCOUNTS_ENABLED=true`, rồi triển khai lại.
   Bấm đăng nhập Google mà quay về với `error=google_config` (log ghi `Google trả lỗi 401`): `GOOGLE_CLIENT_SECRET` trên Cloudflare sai hoặc đã bị thay. Dán lại rồi **triển khai lại**, vì Secret mới chỉ có hiệu lực từ lần triển khai sau.

**Đăng nhập bằng email và mật khẩu** bật cùng lúc với Google và cần migration `0003`. Trình duyệt băm mật khẩu (PBKDF2, 600.000 vòng) rồi mới gửi; máy chủ băm thêm với muối riêng, nên không ai đọc được mật khẩu.
Chưa có dịch vụ gửi email nên **email đăng ký chưa được xác minh** và không có thư đặt lại mật khẩu. Người quên mật khẩu đăng nhập Google bằng đúng email đó, rồi đặt mật khẩu mới trong Hồ sơ & cài đặt.
Vì vậy quyền nhà trường chỉ có khi đăng nhập bằng Google. Sai mật khẩu quá 10 lần trong 15 phút thì email đó bị tạm chặn đăng nhập bằng mật khẩu.

Khi đã bật tài khoản, người đăng nhập dùng AI theo hạn mức riêng và không cần mã truy cập. `AI_ACCESS_CODE` chỉ còn cần nếu muốn cho tài khoản demo dùng AI.

**Chạy thử trên máy, không cần Google:** đặt trong `.env` hai dòng `AUTH_PROVIDER=simulated` và `LOCAL_DB=.wrangler/palspeak.sqlite` (tạo sẵn thư mục `.wrangler`), cần Node 22.16 trở lên.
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
2. Sao lưu, chạy `d1 migrations apply ... --remote`, rồi mới triển khai bản chính. **Phải chạy migration trước khi triển khai mã mới** (thiếu bảng `password_logins` thì mọi tài khoản đều không vào được). Migration chỉ được **thêm** bảng hoặc cột để bản cũ vẫn chạy được.
3. Hỏng thì chọn bản triển khai trước trên Cloudflare Pages → **Rollback**. Không cần quay lui cơ sở dữ liệu.

## 5. Theo dõi và cảnh báo

- **App còn chạy không:** cho một dịch vụ giám sát miễn phí gọi `https://<tên miền>/api/health` mỗi 5 phút. Báo động khi mã trả về khác 200, hoặc khi nội dung có `"nearLimit":true` (một dịch vụ đã dùng từ 80% trần trong ngày).
- **Chi phí:** đặt trần chi tiêu và email cảnh báo ngay trên trang của nhà cung cấp AI và Azure. Trần trong app (`AI_LIMIT_PER_DAY`, `PRONUNCIATION_SECONDS_PER_DAY`...) là lớp thứ hai, không thay thế.
- **Lỗi giao diện:** `SELECT * FROM error_events ORDER BY day DESC, count DESC LIMIT 50`. Chỉ có tên lỗi, vị trí trong mã nguồn và tên trang.
- **Người phụ trách nhận cảnh báo:** *chưa phân công, nhóm điền tên vào đây trước khi mở cho sinh viên.*

**Bật thật chính sách nội dung (CSP):** `public/_headers` đang để `Content-Security-Policy-Report-Only`. Sau một tuần không có dòng `csp ...` lạ trong `error_events`,
đổi tên thành `Content-Security-Policy` rồi triển khai lại. Vài dòng `csp` do tiện ích của trình duyệt gây ra là bình thường.

## 6. Khi có sự cố

| Dấu hiệu | Làm ngay | Sau đó |
|---|---|---|
| Lỗi sau khi phát hành | **Rollback** trên Cloudflare Pages | Sửa trên nhánh, chạy đủ kiểm thử |
| Chi phí tăng bất thường | Xóa `AI_API_KEY` hoặc `CLOUDFLARE_API_TOKEN` (và `AZURE_SPEECH_KEY`), đặt `AI_ENABLED=false`, rồi triển khai lại; app tự về chế độ demo | Xem `ai_usage` theo `user_id`, hạ trần |
| Lộ khóa | Thu hồi khóa ở nhà cung cấp trước, tạo khóa mới, triển khai lại | Tìm nơi lộ; không chỉ xóa khỏi code vì Git vẫn còn |
| Nhà cung cấp AI ngừng | Không cần làm gì: người dùng thử lại hoặc chuyển sang demo, câu đã trả lời vẫn còn | Đổi `AI_PROVIDER`, `AI_MODEL` nếu kéo dài |
| Cơ sở dữ liệu hỏng | `/api/health` trả 503; buổi luyện được giữ trên trình duyệt và tự gửi lại | Khôi phục theo mục 3 |
| Nghi lộ dữ liệu cá nhân | `DELETE FROM auth_sessions` để đăng xuất mọi người, đặt `ACCOUNTS_ENABLED=false` nếu cần | Ghi lại thời điểm, phạm vi; hỏi người phụ trách pháp lý về nghĩa vụ thông báo |

Mỗi quý kiểm tra ngày ngừng của các mô hình đang dùng (`AI_MODEL`, mô hình giọng nói). `gpt-4o-mini` ngừng ngày 14/01/2027.
