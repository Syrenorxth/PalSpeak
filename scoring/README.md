# Bộ câu mẫu để kiểm tra cách chấm điểm

- `samples.js`: 40 câu trả lời **mẫu do nhóm phát triển viết**, không phải của sinh viên thật.
- `ratings/`: điểm do **người thật** chấm. Hiện chưa có điểm nào.

## Cách chấm

1. Chạy `npm run scoring -- --sheet` để tạo `scoring/phieu-cham.csv`.
2. Mỗi người mở một bản riêng, **không xem điểm của nhau hay của app**, điền 3 cột cuối bằng điểm từ 1 đến 10:
   - `relevance`: đúng trọng tâm câu hỏi
   - `clarity`: diễn đạt rõ ràng, độ dài hợp lý
   - `structure`: có cấu trúc (STAR; định nghĩa → ví dụ → so sánh; xử lý sự cố)

   Mốc điểm: 9–10 xuất sắc, 7–8 tốt, 5–6 trung bình, 3–4 yếu, 1–2 lạc đề hoặc vô nghĩa.
3. Lưu dạng CSV vào `scoring/ratings/`, mỗi người một file, ví dụ `nguoi-1.csv`. Repo công khai nên **không dùng tên thật**. Nên có ít nhất 3 người.
4. Chạy `npm run scoring` (chấm theo quy tắc) hoặc `npm run scoring -- --ai` (AI trong `.env`, có tính phí).

Mục tiêu của Phase 2: điểm AI lệch không quá 1,5 điểm so với trung bình người chấm ở ít nhất 80% số câu.

## Chỉnh cách chấm

Tiêu chí, trọng số, mốc điểm và ngưỡng nằm trong `src/data/rubric.js`. Mỗi lần chỉnh phải tăng `SCORING_VERSION`: app lưu số này theo từng buổi và không so sánh điểm giữa hai phiên bản.
