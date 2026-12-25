// Lỗi có thông báo an toàn để hiện cho người dùng, kèm mã để trình duyệt xử lý.
export class ApiError extends Error {
  constructor(status, code, message, headers) {
    super(message)
    Object.assign(this, { status, code, headers })
  }
}
