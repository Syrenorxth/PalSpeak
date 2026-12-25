// Câu gốc với từng từ được tô: đã nghe thấy hay còn thiếu. Từ thiếu có thêm gạch chân, không chỉ dựa vào màu.
export default function ShadowWords({ line }) {
  const missed = line.words.filter((w) => !w.ok).map((w) => w.word)
  return (
    <div className="shadow-line">
      <p className="shadow-words" lang="en">
        {line.words.map((w, i) => <span key={i} className={w.ok ? 'heard' : 'missed'}>{w.word}</span>)}
      </p>
      <p className="muted small">
        {missed.length ? <>Chưa nghe thấy: <strong lang="en">{missed.join(', ')}</strong>.</> : 'Đã nghe thấy đủ mọi từ.'}
        {line.extra.length > 0 && <> Từ thừa: <span lang="en">{line.extra.join(', ')}</span>.</>}
      </p>
    </div>
  )
}
