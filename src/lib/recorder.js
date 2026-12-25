// Ghi âm từ micro thành WAV 16 kHz, một kênh: định dạng mà các dịch vụ giọng nói đều nhận,
// không phụ thuộc trình duyệt ghi ra webm (Chrome), ogg (Firefox) hay mp4 (Safari, iPhone).
const RATE = 16_000
export const MAX_RECORD_SECONDS = 90

const Ctx = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null
export const RECORDING_SUPPORTED = Boolean(Ctx && typeof MediaRecorder !== 'undefined' && navigator.mediaDevices?.getUserMedia)

// samples: Float32Array trong khoảng -1..1
export function encodeWav(samples, rate = RATE) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  samples.forEach((x, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 0x7fff, true))
  return new Blob([view], { type: 'audio/wav' })
}

async function toWav(blob) {
  const ctx = new Ctx()
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer())
    const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * RATE)), RATE)
    const source = offline.createBufferSource()
    source.buffer = decoded
    source.connect(offline.destination)
    source.start()
    const rendered = await offline.startRendering()
    return { wav: encodeWav(rendered.getChannelData(0)), seconds: decoded.duration }
  } finally {
    ctx.close()
  }
}

// Trả về { stop(): { wav, seconds }, cancel() }. onLimit được gọi khi đạt thời lượng tối đa.
export async function startRecording({ maxSeconds = MAX_RECORD_SECONDS, onLimit } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
  const recorder = new MediaRecorder(stream)
  const chunks = []
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
  const timer = setTimeout(() => onLimit?.(), maxSeconds * 1000)
  const release = () => { clearTimeout(timer); stream.getTracks().forEach((t) => t.stop()) }
  recorder.start()
  return {
    stop: async () => {
      if (recorder.state !== 'inactive') {
        await new Promise((resolve) => { recorder.onstop = resolve; recorder.stop() })
      }
      release()
      if (!chunks.length) throw new Error('Không ghi được âm thanh, hãy thử lại.')
      return toWav(new Blob(chunks, { type: recorder.mimeType }))
    },
    cancel: () => { if (recorder.state !== 'inactive') recorder.stop(); release() }
  }
}
