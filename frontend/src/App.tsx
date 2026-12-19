import Login from './Login'
import { me } from './services/api'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import CreateVault from './pages/CreateVault'
import Dashboard from './pages/Dashboard'
import Inbox from './pages/Inbox'
import VaultDetail from './pages/VaultDetail'

export default function App() {
  if (!me()) return <Login />
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="inbox" element={<Inbox />} />
          <Route path="vaults/new" element={<CreateVault />} />
          <Route path="vaults/:id" element={<VaultDetail />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
