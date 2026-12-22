import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

type Tone = 'success' | 'info' | 'warning' | 'danger'
type Question = { title: string; detail: string; action: string; tone?: Tone }
type Notice = { id: number; message: string; tone: Tone }
type Feedback = {
  ask: (options: Question) => Promise<boolean>
  notify: (message: string, tone?: Tone) => void
}

const Context = createContext<Feedback | null>(null)
export function useFeedback() {
  const feedback = useContext(Context)
  if (!feedback) throw new Error('Missing FeedbackProvider')
  return feedback
}

export function trashQuestion(title: string): Question {
  return {
    title: '將「'+title+'」移至回收桶？',
    detail: '移入後會暫停交付，30 天內可還原，逾期將永久刪除。已發出的下載連結最多再有效 90 秒。未儲存的修改將遺失。',
    action: '移至回收桶', tone: 'warning',
  }
}

function SymbolIcon({ tone }: { tone: Tone }) {
  return <span className="feedback-icon" aria-hidden="true">
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9"/>
      <path d={tone === 'success' ? 'M8 12l3 3 5-6' : tone === 'info' ? 'M12 8h.01M12 12v4' : 'M12 8v5M12 16h.01'}/>
    </svg>
  </span>
}

function Toast({ item, dismiss }: { item: Notice; dismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (paused || item.tone === 'danger') return
    const id = window.setTimeout(() => dismiss(item.id), 4500)
    return () => clearTimeout(id)
  }, [item, paused, dismiss])
  return <div className="ak-toast" data-tone={item.tone}
    onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)}
    onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
    <SymbolIcon tone={item.tone}/>
    <p role={item.tone === 'danger' ? 'alert' : 'status'}>{item.message}</p>
    <button type="button" aria-label="關閉通知" onClick={() => dismiss(item.id)}>×</button>
  </div>
}

export default function FeedbackProvider({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const pending = useRef<((ok: boolean) => void) | null>(null)
  const [question, setQuestion] = useState<Question | null>(null)
  const [items, setItems] = useState<Notice[]>([])
  const next = useRef(0)
  const actions = useMemo(() => ({
    ask(options: Question) {
      if (pending.current) return Promise.resolve(false)
      return new Promise<boolean>(resolve => {
        pending.current = resolve
        setQuestion(options)
      })
    },
    notify(message: string, tone: Tone = 'success') {
      const item = { id: ++next.current, message, tone }
      setItems(old => [...old.slice(-2), item])
    },
    dismiss(id: number) { setItems(old => old.filter(item => item.id !== id)) },
    finish(ok: boolean) {
      const resolve = pending.current
      pending.current = null
      dialog.current?.close()
      setQuestion(null)
      resolve?.(ok)
    },
  }), [])
  useEffect(() => {
    if (!question) return
    dialog.current?.showModal()
    const cancel = () => actions.finish(false)
    window.addEventListener('popstate', cancel)
    return () => window.removeEventListener('popstate', cancel)
  }, [question, actions])

  return <Context.Provider value={actions}>
    {children}
    <div className="ak-notices" aria-label="操作通知">
      {items.map(item => <Toast key={item.id} item={item} dismiss={actions.dismiss}/>)}
    </div>
    <dialog ref={dialog} className="ak-dialog" data-tone={question?.tone ?? 'info'}
      aria-labelledby="question-title" aria-describedby="question-detail"
      onCancel={e => { e.preventDefault(); actions.finish(false) }}
      onClick={e => { if (e.target === e.currentTarget) actions.finish(false) }}>
      {question && <div className="ak-panel">
        <header><SymbolIcon tone={question.tone ?? 'info'}/>
          <h2 id="question-title">{question.title}</h2>
        </header>
        <p id="question-detail">{question.detail}</p>
        <footer>
          <button type="button" onClick={() => actions.finish(false)}>先不要</button>
          <button type="button" className="primary" onClick={() => actions.finish(true)}>{question.action}</button>
        </footer>
      </div>}
    </dialog>
  </Context.Provider>
}
