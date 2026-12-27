import { PublicHeader, PublicFooter } from '../components/Layout.jsx'

const SECTIONS = [
  ['Mục đích sử dụng', 'PalSpeak là công cụ luyện tập. Điểm số và nhận xét chỉ giúp người học biết cần cải thiện phần nào, không phải đánh giá chính thức về năng lực tuyển dụng. Ở chế độ demo và AI mô phỏng, điểm là ước tính theo quy tắc, không do AI chấm. Tên doanh nghiệp trong bài luyện là doanh nghiệp mô phỏng.'],
  ['Tài khoản trên máy chủ', 'Khi bản đang dùng có nút Đăng nhập bằng Google, bạn có thể tạo tài khoản bằng email hoặc bằng Google. Với email, mật khẩu được băm ngay trên thiết bị của bạn; máy chủ chỉ nhận và lưu mã băm, không đọc được mật khẩu, và chưa kiểm tra email có đúng là của bạn không. Với Google, PalSpeak nhận tên, email và mã tài khoản của bạn, không nhận mật khẩu. Nếu bạn dùng cả hai với cùng một email, hai cách được nối thành một tài khoản. Sau khi bạn đồng ý, máy chủ của PalSpeak trên Cloudflare lưu hồ sơ, câu trả lời dạng chữ, điểm, nhận xét, kết quả quét CV/JD (không có toàn văn), các lần đồng ý và số lượt dùng AI mỗi ngày. Trình duyệt chỉ giữ một cookie đăng nhập trong 30 ngày, bản nháp và những thay đổi chưa gửi được. Bạn có thể tải về hoặc xóa toàn bộ trong Hồ sơ & cài đặt; bản sao lưu của cơ sở dữ liệu tự hết hạn sau tối đa 30 ngày. Lịch sử cũ trên trình duyệt chỉ được đưa lên khi bạn chọn nhập.'],
  ['Tài khoản trên trình duyệt', 'Tài khoản demo và tài khoản tạo khi chưa có đăng nhập Google được lưu ngay trên trình duyệt của bạn (localStorage), PalSpeak không lưu trên máy chủ. Buổi phỏng vấn đang dở cũng được lưu nháp tại đây và tự hết hạn sau 3 ngày. Xóa dữ liệu trình duyệt sẽ xóa luôn tài khoản. Bạn có thể tải hoặc xóa dữ liệu trong Hồ sơ & cài đặt.'],
  ['Giọng nói', 'Đọc câu hỏi và nhận diện giọng nói dùng Web Speech API có sẵn trong trình duyệt. Khi trả lời bằng micro, trình duyệt (Chrome, Edge) có thể gửi âm thanh lên máy chủ nhận diện của nhà cung cấp trình duyệt. Nếu trình duyệt không tự nhận diện được và máy chủ có bật dịch vụ giọng nói, app sẽ hỏi bạn đồng ý trước, rồi gửi đoạn ghi âm qua máy chủ PalSpeak tới Cloudflare Workers AI để chuyển thành chữ; câu tiếng Anh cần đọc cũng có thể được gửi tới dịch vụ này để tạo giọng nói. PalSpeak không lưu bản ghi âm, chỉ lưu phần chữ đã nhận diện. Nhận xét luyện nói là ước tính từ phần chữ. Riêng nút chấm phát âm trong bài nghe và nói lại (nếu có bật) gửi đoạn ghi âm câu bạn đọc tới Microsoft Azure Speech sau khi bạn đồng ý riêng; PalSpeak không lưu bản ghi âm lẫn điểm phát âm.'],
  ['Chế độ AI', 'Khi bật AI thật, nội dung câu hỏi và câu trả lời dạng chữ được gửi tới nhà cung cấp mô hình ngôn ngữ (OpenAI, Google Gemini hoặc Cloudflare) để đóng vai người phỏng vấn và chấm điểm, đi qua máy chủ trung gian của PalSpeak trên Cloudflare. Máy chủ này không lưu nội dung, chỉ đếm số lượt gọi theo địa chỉ mạng đã được mã hóa một chiều để chống lạm dụng. Tùy gói dịch vụ, nhà cung cấp AI có thể lưu hoặc dùng nội dung để cải thiện sản phẩm của họ (ví dụ gói miễn phí của Google Gemini). Không nhập thông tin cá nhân nhạy cảm vào câu trả lời.'],
  ['CV và mô tả công việc (JD)', 'File CV/JD được đọc ngay trên trình duyệt, không tải file lên. Ở chế độ demo, nội dung chỉ được xử lý trên trình duyệt. Ở chế độ AI, phần chữ của CV và JD được gửi tới nhà cung cấp AI để phân tích, soạn câu hỏi và hỏi đào sâu. PalSpeak không lưu toàn văn CV/JD, nhưng lịch sử trên trình duyệt có giữ tên vị trí, công ty, kết quả quét, bản tóm tắt CV/JD và các câu hỏi (có thể nhắc tới chi tiết trong CV). Hãy xóa số điện thoại, địa chỉ, số giấy tờ trước khi gửi.'],
  ['Nhà trường', 'Chỉ khi bạn nhập mã lớp và bấm đồng ý, nhà trường mới xem được tên của bạn, số buổi luyện, điểm theo tiêu chí, số chủ đề đã hoàn thành và lần luyện gần nhất, tính từ lúc vào lớp. Nhà trường không xem được câu trả lời, nội dung luyện nói, CV, email hay các buổi trước đó. Kết quả khảo sát chỉ hiện ở dạng tổng hợp từ 5 sinh viên trở lên. Bạn có thể rời lớp bất cứ lúc nào trong Hồ sơ & cài đặt, và nhà trường mất quyền xem ngay lúc đó. Tài khoản nhà trường do nhóm PalSpeak duyệt.'],
  ['Báo lỗi kỹ thuật', 'Ở bản có máy chủ, khi giao diện gặp lỗi, app gửi tên loại lỗi, vị trí trong mã nguồn và tên trang để nhóm sửa. Báo cáo không có tên, tài khoản, câu trả lời, CV hay nội dung thông điệp lỗi. Máy chủ chỉ đếm số lần theo ngày và xóa sau 90 ngày.']
]

export default function TermsPage() {
  return (
    <div className="landing">
      <PublicHeader solid />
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
