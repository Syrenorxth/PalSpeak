// Trạng thái dùng chung toàn app: tài khoản, tiến độ, giao diện sáng/tối, thông báo.
// Có hai loại tài khoản: trên trình duyệt (demo và tài khoản cũ) và trên máy chủ (user.remote, đăng nhập bằng email hoặc Google).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import * as auth from '../services/auth.js'
import * as remote from '../services/remote.js'
import { removeDraft } from '../services/drafts.js'
import { storage } from '../services/storage.js'
import { loadProgress, saveProgress } from '../lib/progress.js'

const Ctx = createContext(null)
const THEME_KEY = 'palspeak:theme'

export function AppProvider({ children }) {
  const [user, setUser] = useState(auth.currentUser)
  // Giữ tiến độ kèm id tài khoản, tránh ghi nhầm tiến độ của người này sang người khác khi đổi tài khoản.
  const [store, setStore] = useState(() => ({ userId: user?.id ?? null, data: loadProgress(user?.id) }))
  // 'loading' khi đang hỏi máy chủ xem đã đăng nhập chưa, 'error' khi không hỏi được.
  const [boot, setBoot] = useState(() => (remote.ACCOUNTS && !user ? 'loading' : 'ready'))
  const [theme, setThemeState] = useState(() => storage.get(THEME_KEY, 'light'))
  const [toasts, setToasts] = useState([])
  const toastId = useRef(0)
  const outbox = useRef(null)

  useEffect(() => {
    const root = document.documentElement
    if (theme === 'system') root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', theme)
  }, [theme])

  const setTheme = useCallback((t) => {
    setThemeState(t)
    storage.set(THEME_KEY, t)
  }, [])

  const setProgress = useCallback((next) => {
    setStore((s) => ({ ...s, data: typeof next === 'function' ? next(s.data) : next }))
  }, [])

  const toast = useCallback((text, tone = 'info') => {
    const id = ++toastId.current
    setToasts((t) => [...t, { id, text, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000)
  }, [])

  const dismissToast = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  // Hết dung lượng hoặc bị chặn lưu trữ: báo một lần, không im lặng làm mất tiến độ.
  const [saveOk, setSaveOk] = useState(true)
  useEffect(() => { if (!store.remote) setSaveOk(saveProgress(store.userId, store.data)) }, [store])
  useEffect(() => {
    if (!saveOk) toast('Trình duyệt không lưu được tiến độ (hết dung lượng hoặc chặn lưu trữ). Hãy tải dữ liệu về ở Hồ sơ & cài đặt.', 'warn')
  }, [saveOk, toast])

  const signIn = useCallback((u) => {
    setUser(u)
    setStore({ userId: u.id, data: loadProgress(u.id) })
    return u
  }, [])

  const enter = useCallback(({ user: u, progress }) => {
    setUser(u)
    setStore({ userId: u.id, data: progress, remote: true })
    return u
  }, [])

  const signOut = useCallback(() => {
    remote.forgetEntries()
    setUser(null)
    setStore({ userId: null, data: loadProgress(null) })
  }, [])

  // ---------- Tài khoản trên máy chủ ----------
  const retryBoot = useCallback(async () => {
    setBoot('loading')
    try {
      enter(await remote.api('me'))
      setBoot('ready')
    } catch (e) {
      // 401: chưa đăng nhập. 'config': máy chủ chưa bật tài khoản, vẫn dùng được tài khoản demo.
      setBoot(e.status === 401 || e.code === 'config' ? 'ready' : 'error')
    }
  }, [enter])
  const [asks] = useState(boot === 'loading')
  useEffect(() => { if (asks) retryBoot() }, [asks, retryBoot])

  const remoteId = user?.remote ? user.id : null
  useEffect(() => {
    if (!remoteId) return
    let told = false
    const box = remote.createOutbox(remoteId, {
      onProgress: (data) => { told = false; setStore((s) => (s.userId === remoteId ? { ...s, data } : s)) },
      onDropped: (reason) => toast(`Máy chủ không lưu thay đổi vừa rồi: ${reason}`, 'warn'),
      onLogin: () => { toast('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại; buổi luyện chưa gửi vẫn được giữ trên trình duyệt này.', 'warn'); signOut() },
      onWaiting: () => { if (!told) toast('Chưa gửi được lên máy chủ. Thay đổi được giữ trên trình duyệt này và sẽ tự gửi lại.', 'warn'); told = true }
    })
    outbox.current = box
    box.flush()
    window.addEventListener('online', box.flush)
    return () => {
      window.removeEventListener('online', box.flush)
      box.close()
      outbox.current = null
    }
  }, [remoteId, toast, signOut])

  // Báo cho máy chủ một thay đổi (xem services/remote.js). Tài khoản trên trình duyệt thì không làm gì.
  const sync = useCallback((event) => outbox.current?.push(event), [])

  const value = useMemo(() => ({
    user,
    boot,
    retryBoot,
    skipBoot: () => setBoot('ready'),
    progress: store.data,
    setProgress,
    sync,
    theme,
    setTheme,
    toasts,
    toast,
    dismissToast,
    register: async (data) => (remote.ACCOUNTS ? enter(await remote.register(data)) : signIn(await auth.register(data))),
    login: async (data) => {
      if (!remote.ACCOUNTS) return signIn(await auth.login(data))
      try {
        return enter(await remote.login(data))
      } catch (e) {
        // Tài khoản cũ chỉ có trên trình duyệt này vẫn đăng nhập được.
        const old = e.code === 'credentials' && await auth.login(data).catch(() => null)
        if (!old) throw e
        return signIn(old)
      }
    },
    loginDemo: async (role) => signIn(await auth.loginDemo(role)),
    logout: async ({ all = false } = {}) => {
      if (user?.remote) {
        await outbox.current?.flush()
        await remote.api('auth/logout', 'POST', { all })
      } else await auth.logout()
      signOut()
    },
    updateUser: async (patch) => {
      const u = user.remote ? (await remote.api('me', 'PATCH', patch)).user : await auth.updateUser(user.id, patch)
      setUser(u)
      return u
    },
    // Nhận bản mới của tài khoản từ một API khác (đồng ý điều khoản, vào lớp, nhập lịch sử).
    applyRemote: ({ user: u, progress }) => {
      if (u) setUser(u)
      if (progress) setProgress(progress)
    },
    deleteAccount: async () => {
      if (user.remote) {
        await remote.api('me', 'DELETE')
        remote.removeOutbox(user.id)
        removeDraft(user.id)
      } else await auth.deleteUser(user.id)
      signOut()
    }
  }), [user, boot, retryBoot, store, setProgress, sync, theme, setTheme, toasts, toast, dismissToast, signIn, enter, signOut])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useApp = () => useContext(Ctx)
