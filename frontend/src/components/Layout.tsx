import AccountMenu from './AccountMenu'
import { Brand } from './Midnight'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { username, avatarRequest, getDisplayName } from '../services/api'
import { useEffect, useState } from 'react'
import { Badge, useFeed } from './NotificationFeed'
import Notifications from './Notifications'

const link = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-3 py-1.5 text-sm transition ${isActive ? 'bg-violet-400/15 text-violet-100' : 'text-slate-400 hover:text-white'}`

export default function Layout() {
  const { inbox } = useFeed()
  const { pathname } = useLocation()
  const [image, setImage] = useState<string | null>()
  useEffect(() => {
    let current = true
    avatarRequest().then(result => { if (current) setImage(result.image) })
      .catch(() => { if (current) setImage('') })
    return () => { current = false }
  }, [])
  const [label, setLabel] = useState(username)
  useEffect(() => {
    if (pathname === '/profile') return
    let current = true
    getDisplayName().then(value => { if (current) setLabel(value) }).catch(() => {})
    return () => { current = false }
  }, [pathname === '/profile'])

  return (
    <>
      <header className="site-header sticky top-0 z-40 border-b border-white/5">
        <div className="header-inner mx-auto flex flex-wrap gap-3 max-w-6xl items-center justify-between px-4 py-3">
          <NavLink to="/" className="flex items-center gap-2 text-lg font-semibold text-white">
            <Brand />
          </NavLink>
          <nav className="flex items-center gap-1">
            <NavLink to="/" end className={link}>
              儀表板
            </NavLink>
            <NavLink to="/inbox" className={link}>
              <span className="relative">收件匣<Badge count={inbox.size} /></span>
            </NavLink>
            <NavLink
              to="/vaults/new"
              className="primary ml-2 px-3 py-2 text-sm"
            >
              ＋ 建立保管箱
            </NavLink>
          </nav>
          <Notifications />
          <AccountMenu image={image} label={label}/>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet key={pathname} context={{setLabel, image, setImage}} />
      </main>
    </>
  )
}
