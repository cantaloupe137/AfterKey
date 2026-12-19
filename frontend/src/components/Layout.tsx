import { NavLink, Outlet } from 'react-router-dom'
import { username, logout } from '../services/api'
import Notifications from './Notifications'

const link = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-3 py-1.5 text-sm transition ${isActive ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'}`

export default function Layout() {

  return (
    <>
      <div className="starfield" />
      <header className="sticky top-0 z-40 border-b border-white/5 bg-ink/70 backdrop-blur">
        <div className="mx-auto flex flex-wrap gap-3 max-w-6xl items-center justify-between px-4 py-3">
          <NavLink to="/" className="flex items-center gap-2 text-lg font-semibold text-white">
            <span className="text-xl" aria-hidden>🗝️</span>
            AfterKey
          </NavLink>
          <nav className="flex items-center gap-1">
            <NavLink to="/" end className={link}>
              儀表板
            </NavLink>
            <NavLink to="/inbox" className={link}>
              收件匣
            </NavLink>
            <NavLink
              to="/vaults/new"
              className="ml-2 rounded-lg bg-gradient-to-r from-violet-500 to-cyan-500 px-3 py-1.5 text-sm font-medium text-white hover:opacity-90"
            >
              ＋ 建立保管箱
            </NavLink>
          </nav>
          <Notifications />
          <button className="text-sm text-cyan-200" onClick={logout}>{username()} · 登出</button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </>
  )
}
