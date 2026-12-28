import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { logout, username } from '../services/api'

export function Avatar({ image, label, large = false }: { image?: string | null; label: string; large?: boolean }) {
  return <span aria-hidden className={'grid shrink-0 place-items-center overflow-hidden rounded-full border border-violet-300/30 bg-violet-400/20 font-semibold text-violet-100 ' + (large ? 'size-20 text-3xl' : 'size-9')}>
    {image ? <img className="size-full object-cover" src={image} alt=""/> : Array.from(label)[0]}
  </span>
}

export default function AccountMenu({ image, label }: { image?: string | null; label: string }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const location = useLocation()
  useEffect(() => setOpen(false), [location])
  useEffect(() => {
    if (!open) return
    function outside(event: Event) {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus() }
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
  const item = 'flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-violet-300/10 focus-visible:bg-violet-300/10'
  return <div ref={root} className="relative text-sm">
    <button type="button" ref={trigger} aria-label="帳號選單" title="帳號選單" aria-expanded={open}
      aria-controls="account-dropdown" onClick={()=>setOpen(!open)}
      className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 py-1 pl-1 pr-3 hover:border-violet-300/50 aria-expanded:border-violet-300/60">
      <Avatar label={label} image={image}/>
      <span className="hidden max-w-32 truncate sm:block">{label}</span>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className={open ? 'rotate-180' : ''}>
        <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/>
      </svg>
    </button>
    {open && <div id="account-dropdown" className="absolute right-0 top-full z-50 mt-3 w-64 max-w-[90vw] rounded-2xl border border-violet-200/20 bg-linear-to-br from-[#242447] to-[#0e1429] p-2 shadow-2xl">
      <div className="mb-1 flex items-center gap-3 border-b border-white/10 px-3 py-3">
        <Avatar image={image} label={label}/>
        <div className="min-w-0"><p className="truncate font-semibold text-white">{label}</p>
          <p className="truncate text-xs text-slate-400">@{username()}</p></div>
      </div>
      <Link className={item} to="/profile">
        <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 7 0 0 1 16 0"/></svg>個人資料與頭像
      </Link>
      <Link className={item} to="/profile#email">
        <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="m3 7 9 6 9-6"/></svg>電子郵件通知
      </Link>
      <button className={item+' w-full text-rose-200'} type="button" onClick={logout}>
        <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5"/></svg>登出
      </button>
    </div>}
  </div>
}
