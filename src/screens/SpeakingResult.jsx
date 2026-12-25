// Nhận xét một buổi luyện nói. Không có điểm tổng và không gọi là "phát âm": mọi số đo đều tính từ chữ đã nhận diện.
import Icon from '../components/Icons.jsx'
import ShadowWords from '../components/ShadowWords.jsx'
import { isEstimate, modeOf } from '../lib/modes.js'

const PACE_NAME = { slow: 'Chậm', good: 'Vừa phải', fast: 'Nhanh' }

export default function SpeakingResult({ entry, onRetry, onHome }) {
  const { result, turns } = entry
  const { pace, fillers, grammar, vocabulary, shadow } = result
  const engine = result.scoring.engine
  return (
    <div className="feedback speaking-result">
      <p className="estimate-note banner"><Icon name="info" />
        <span>
          <strong>Kết quả ước tính.</strong> {isEstimate(engine) ? 'Nhận xét theo quy tắc, không phải của AI thật. ' : 'Ngữ pháp và từ vựng do AI nhận xét. '}
          PalSpeak chỉ đọc phần chữ đã nhận diện nên không đánh giá được phát âm, và trình duyệt có thể đã bỏ bớt từ đệm.
        </span>
      </p>

      <div className="stats">
        {shadow && <div className="stat card"><span className="stat-icon green"><Icon name="target" /></span><div><span className="stat-label">Từ khớp câu gốc</span><strong>{shadow.percent}%</strong><small>{shadow.lines.length} câu</small></div></div>}
        <div className="stat card"><span className="stat-icon brand"><Icon name="chat" /></span><div><span className="stat-label">Số từ đã nói</span><strong>{result.words}</strong><small>{result.spoken ? `Khoảng ${result.seconds} giây` : 'Trả lời bằng cách gõ'}</small></div></div>
        <div className="stat card"><span className="stat-icon accent"><Icon name="clock" /></span><div><span className="stat-label">Tốc độ (ước tính)</span><strong>{pace ? pace.wpm : '–'}</strong><small>{pace ? `từ/phút · ${PACE_NAME[pace.level]}` : result.spoken ? 'Nói dài hơn để đo được' : 'Chỉ đo khi nói bằng micro'}</small></div></div>
        <div className="stat card"><span className="stat-icon orange"><Icon name="alert" /></span><div><span className="stat-label">Từ đệm nghe thấy</span><strong>{fillers.count}</strong><small lang="en">{fillers.list.map((f) => `${f.word} ×${f.count}`).join(', ') || '–'}</small></div></div>
      </div>
      {pace && <p className="tip"><Icon name="info" size={16} /><span>{pace.note}</span></p>}

      {shadow && (
        <section className="card">
          <h3 className="block-title"><Icon name="speaker" size={16} /> Từng câu</h3>
          <ol className="shadow-list">
            {shadow.lines.map((l, i) => <li key={i}><ShadowWords line={l} /><span className="tag">{l.percent}%</span></li>)}
          </ol>
        </section>
      )}

      {grammar && (
        <section className="card">
          <h3 className="block-title"><Icon name="check" size={16} /> Ngữ pháp</h3>
          {grammar.length ? (
            <ul className="issues">
              {grammar.map((g, i) => (
                <li key={i}><span className="err-num big">{i + 1}</span><div><span className="issue-quote" lang="en">“{g.text}”</span><span>{g.issue}</span>{g.fix && <span className="issue-fix" lang="en">→ {g.fix}</span>}</div></li>
              ))}
            </ul>
          ) : <p className="muted">{isEstimate(engine) ? 'Quy tắc có sẵn chưa phát hiện lỗi nào. Quy tắc chỉ nhận ra một số lỗi phổ biến, nên vẫn có thể còn lỗi khác.' : 'AI chưa thấy lỗi ngữ pháp nào đáng kể.'}</p>}
        </section>
      )}

      {vocabulary && (
        <section className="card">
          <h3 className="block-title"><Icon name="book" size={16} /> Từ vựng</h3>
          {vocabulary.used.length > 0 && <p>Đã dùng: <strong lang="en">{vocabulary.used.join(', ')}</strong></p>}
          {vocabulary.unused.length > 0 && <p className="muted">Lần sau thử dùng: <span lang="en">{vocabulary.unused.join(', ')}</span></p>}
          {vocabulary.repeated.map((v) => <p key={v.word}><strong lang="en">{v.word}</strong>{v.count ? ` (${v.count} lần)` : ''} → thử <span lang="en">{v.suggest}</span></p>)}
          {!vocabulary.used.length && !vocabulary.unused.length && !vocabulary.repeated.length && <p className="muted">Chưa có gợi ý từ vựng cho buổi này.</p>}
        </section>
      )}

      {(result.strengths?.length > 0 || result.improvements?.length > 0) && (
        <section className="card two-col">
          <div><h4>Điểm tốt</h4><ul className="cv-list">{(result.strengths || []).map((s, i) => <li key={i}>{s}</li>)}</ul></div>
          <div><h4>Nên cải thiện</h4><ul className="cv-list">{(result.improvements || []).map((s, i) => <li key={i}>{s}</li>)}</ul></div>
        </section>
      )}
      {result.sample && <section className="model"><h4>Cách nói mẫu</h4><p lang="en">{result.sample}</p></section>}

      {!shadow && (
        <details className="card">
          <summary>Xem lại lời đã nói</summary>
          <div className="chat-list" lang="en">{turns.map((t, i) => <div key={i} className={`msg ${t.who === 'me' ? 'candidate' : 'interviewer'}`}><p>{t.text}</p></div>)}</div>
        </details>
      )}
      <p className="muted small">Cách nhận xét: {modeOf(engine).name}.</p>
      <div className="actions">
        <button className="btn btn-accent" onClick={onRetry}><Icon name="refresh" size={16} /> Luyện lại bài này</button>
        <button className="btn btn-ghost" onClick={onHome}>Chọn bài khác</button>
      </div>
    </div>
  )
}
