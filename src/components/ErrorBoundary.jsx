// Lưới an toàn cuối cùng: một lỗi khi vẽ trang sẽ hiện thông báo thay vì để màn hình trắng.
import { Component } from 'react'
import { reportError } from '../lib/monitor.js'

export default class ErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    reportError(error)
  }

  // Sang trang khác thì thử hiển thị lại bình thường.
  componentDidUpdate(prev) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false })
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="crash" role="alert">
        <h1>Trang này gặp lỗi</h1>
        <p>Dữ liệu đã lưu trên trình duyệt vẫn còn. Hãy tải lại trang, hoặc quay về trang chủ.</p>
        <div className="actions left">
          <button className="btn btn-primary" onClick={() => window.location.reload()}>Tải lại trang</button>
          <a className="btn btn-ghost" href="#/">Về trang chủ</a>
        </div>
      </div>
    )
  }
}
