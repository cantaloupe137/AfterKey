import { useState } from 'react'
import Login from './Login'
import { AcceptInvite } from './components/Invitations'
import { me } from './services/api'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { NotificationFeed } from './components/NotificationFeed'
import Layout from './components/Layout'
import Profile from './pages/Profile'
import CreateVault from './pages/CreateVault'
import Dashboard from './pages/Dashboard'
import Inbox from './pages/Inbox'
import VaultDetail from './pages/VaultDetail'

export default function App() {
  const [signedIn, setSignedIn] = useState(() => !!me())
  if (!signedIn) return <Login onSuccess={() => setSignedIn(true)} />
  const invite = /^#invite=([a-f0-9-]{36})\.([A-Za-z0-9_-]{43})$/.exec(location.hash)
  if (invite) return <AcceptInvite vid={invite[1]} token={invite[2]} />
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<NotificationFeed><Layout /></NotificationFeed>}>
          <Route index element={<Dashboard />} />
          <Route path="inbox" element={<Inbox />} />
          <Route path="profile" element={<Profile />} />
          <Route path="vaults/new" element={<CreateVault />} />
          <Route path="vaults/:id" element={<VaultDetail />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
