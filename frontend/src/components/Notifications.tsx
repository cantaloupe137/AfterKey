import { useState, useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Badge, useFeed } from './NotificationFeed'
import { formatDate } from '../lib/rules'
import { Icon } from './Midnight'
import '../notifications.css'
export default function Notifications() {
  const [open, setOpen] = useState(false)
  const [onlyUnread, setOnlyUnread] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const { messages, mark, unread, saving, error, loading } = useFeed()
  const location = useLocation()
  useEffect(() => setOpen(false), [location])
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') { setOpen(false); trigger.current?.focus() }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  const visible = onlyUnread ? messages.filter(m => !m.read) : messages
  return <div ref={root} className="relative">
    <button ref={trigger} type="button" className="bell-button" aria-label={`通知中心，${unread} 則未讀`}
      aria-expanded={open} aria-controls="notification-center" onClick={() => setOpen(!open)}>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 9a6 6 0 1 1 12 0c0 5 2.5 6.5 2.5 8H3.5C3.5 15.5 6 14 6 9ZM10 20q2 3 4 0M12 3V2"/>
      </svg>
      <Badge count={unread}/>
    </button>
    {open && <section id="notification-center" aria-label="通知中心" className="notification-panel">
      <div className="flex items-center justify-between gap-2 p-4">
        <h2 className="font-semibold text-white">通知中心</h2>
        <button type="button" disabled={!unread || saving} onClick={() => mark(messages)}
          className="text-sm text-violet-200 disabled:opacity-40">{saving ? '更新中…' : '全部標記已讀'}</button>
      </div>
      <div className="flex gap-2 px-4 pb-3">
        {['全部','未讀（'+unread+'）'].map((label,i) =>
          <button type="button" key={i} aria-pressed={onlyUnread===!!i} onClick={()=>setOnlyUnread(!!i)}
            className="rounded-full px-3 py-1 text-xs text-slate-300 aria-pressed:bg-violet-400/20 aria-pressed:text-violet-100">{label}</button>)}
      </div>
      <div className="notice-list">
        {(error || !visible.length) && <p className="p-6 text-center text-sm text-slate-300" role="status">
          {error || (loading ? '載入中…' : onlyUnread ? '通知都已讀完' : '目前沒有通知')}
        </p>}
        {visible.map(m => <Link key={m.key} to={'/vaults/'+m.vaultId} className="notice-row" data-unread={!m.read}
          onClick={() => { void mark([m]); setOpen(false) }}>
          <span className={m.eventType==='UNLOCKED' ? 'text-emerald-300' : 'text-violet-200'}>
            {m.eventType==='APPROVED' ? '✓' : <Icon type={m.eventType==='UNLOCKED' ? 'UNLOCKED' : m.eventType==='REOPEN' ? 'DRAFT' : m.eventType==='CANCELLED' ? 'CANCELLED' : 'LOCKED'}/>}
          </span>
          <div className="min-w-0">
            <p className="font-medium text-white">{m.title}</p>
            <p className="text-slate-300">{m.text}</p>
            <time dateTime={m.timestamp} className="text-xs text-slate-400">{formatDate(m.timestamp)}</time>
          </div>
          {!m.read && <span className="unread-dot" aria-label="未讀"/>}
        </Link>)}
      </div>
      <div className="p-4"><Link to="/profile" className="text-sm text-cyan-200 hover:underline">個人設定與電子郵件通知</Link></div>
    </section>}
  </div>
}
