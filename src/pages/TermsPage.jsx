import { PublicHeader, PublicFooter } from '../components/Layout.jsx'

const SECTIONS = [
  ['Mục đích sử dụng', 'PalSpeak là công cụ luyện tập. Điểm số và nhận xét chỉ giúp người học biết cần cải thiện phần nào, không phải đánh giá chính thức về năng lực tuyển dụng. Ở chế độ demo và AI mô phỏng, điểm là ước tính theo quy tắc, không do AI chấm. Tên doanh nghiệp trong bài luyện là doanh nghiệp mô phỏng.'],
  ['Dữ liệu tài khoản', 'Ở bản thử nghiệm, tài khoản, hồ sơ và tiến độ luyện tập được lưu ngay trên trình duyệt của bạn (localStorage), PalSpeak không lưu trên máy chủ. Buổi phỏng vấn đang dở cũng được lưu nháp tại đây và tự hết hạn sau 3 ngày. Xóa dữ liệu trình duyệt sẽ xóa luôn tài khoản. Bạn có thể tải hoặc xóa dữ liệu trong Hồ sơ & cài đặt.'],
  ['Giọng nói', 'Đọc câu hỏi và nhận diện giọng nói dùng Web Speech API có sẵn trong trình duyệt. Khi trả lời bằng micro, trình duyệt (Chrome, Edge) có thể gửi âm thanh lên máy chủ nhận diện của nhà cung cấp trình duyệt. Nếu trình duyệt không tự nhận diện được và máy chủ có bật dịch vụ giọng nói, app sẽ hỏi bạn đồng ý trước, rồi gửi đoạn ghi âm qua máy chủ PalSpeak tới Cloudflare Workers AI để chuyển thành chữ; câu tiếng Anh cần đọc cũng có thể được gửi tới dịch vụ này để tạo giọng nói. PalSpeak không lưu bản ghi âm, chỉ lưu phần chữ đã nhận diện. Kết quả luyện nói là ước tính từ phần chữ, không phải điểm phát âm.'],
  ['Chế độ AI', 'Khi bật AI thật, nội dung câu hỏi và câu trả lời dạng chữ được gửi tới nhà cung cấp mô hình ngôn ngữ (OpenAI hoặc Google Gemini) để đóng vai người phỏng vấn và chấm điểm, đi qua máy chủ trung gian của PalSpeak trên Cloudflare. Máy chủ này không lưu nội dung, chỉ đếm số lượt gọi theo địa chỉ mạng đã được mã hóa một chiều để chống lạm dụng. Tùy gói dịch vụ, nhà cung cấp AI có thể lưu hoặc dùng nội dung để cải thiện sản phẩm của họ (ví dụ gói miễn phí của Google Gemini). Không nhập thông tin cá nhân nhạy cảm vào câu trả lời.'],
  ['CV và mô tả công việc (JD)', 'File CV/JD được đọc ngay trên trình duyệt, không tải file lên. Ở chế độ demo, nội dung chỉ được xử lý trên trình duyệt. Ở chế độ AI, phần chữ của CV và JD được gửi tới nhà cung cấp AI để phân tích, soạn câu hỏi và hỏi đào sâu. PalSpeak không lưu toàn văn CV/JD, nhưng lịch sử trên trình duyệt có giữ tên vị trí, công ty, kết quả quét, bản tóm tắt CV/JD và các câu hỏi (có thể nhắc tới chi tiết trong CV). Hãy xóa số điện thoại, địa chỉ, số giấy tờ trước khi gửi.'],
  ['Nhà trường', 'Khi bạn nhập mã lớp, nhà trường chỉ xem được số liệu tổng hợp: số buổi luyện, điểm theo tiêu chí, chủ đề đã hoàn thành. Nhà trường không xem được nội dung câu trả lời của bạn.']
]

export default function TermsPage() {
  return (
    <div className="landing">
      <PublicHeader />
      <section className="hero slim">
        <div className="hero-bg" aria-hidden="true" />
        <div className="public-inner">
          <h1>Điều khoản & quyền riêng tư</h1>
          <p>Bản thử nghiệm MVP · cập nhật tháng 12/2026</p>
        </div>
      </section>
      <section className="band">
        <div className="public-inner prose">
          {SECTIONS.map(([h, p], i) => (
            <div key={h}>
              <h2>{i + 1}. {h}</h2>
              <p>{p}</p>
            </div>
          ))}
        </div>
      </section>
      <PublicFooter />
    </div>
  )
}
