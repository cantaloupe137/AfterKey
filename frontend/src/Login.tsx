import { Brand, VaultArt } from './components/Midnight'
import { useState, type FormEvent } from 'react'
import { login } from './services/api'

export default function Login({ onSuccess }: { onSuccess: () => void }) {
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [challenge, setChallenge] = useState<string>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const next = await login(user.trim(), pass, challenge)
      if (next) { setChallenge(next); setPass('') }
      else onSuccess()
    } catch (e) {
      setError(e instanceof Error ? e.message : '無法登入')
    } finally { setBusy(false) }
  }
  const input = 'mt-2 block w-full rounded-xl border border-white/15 bg-ink/70 px-4 py-3 text-white focus:border-cyan-300 outline-none'
  return <main className="login-wrap">
    <div className="starfield"/>
    <section className="login-art">
      <Brand />
      <VaultArt />
      <h2>封存此刻，交給未來。</h2>
      <p>由你決定，誰能在什麼時候開啟檔案。</p>
    </section>
    <form onSubmit={submit} className="glass login-form space-y-5">
      <p className="eyebrow">AFTERKEY &nbsp; / &nbsp; SIGN IN</p>
      <h1 className="text-2xl font-semibold text-white">{challenge ? '設定新密碼' : '登入數位保管箱'}</h1>
      <p className="text-sm leading-6 text-slate-300">{challenge ? '至少 8 碼，包含大小寫英文字母、數字及符號。' : '請使用小組帳號登入。課堂展示環境僅供測試，請勿存放私人資料。'}</p>
      <label className="block text-sm">帳號<input required autoComplete="username" disabled={!!challenge} value={user} onChange={e=>setUser(e.target.value)} className={input}/></label>
      <label className="block text-sm">{challenge ? '新密碼' : '密碼'}<input key={challenge?'new':'current'} required type="password" autoComplete={challenge?'new-password':'current-password'} value={pass} onChange={e=>setPass(e.target.value)} className={input}/></label>
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      <button disabled={busy} className="primary w-full py-3 disabled:opacity-60">{busy ? '驗證中…' : challenge ? '確認並登入' : '登入'}</button>
      {challenge && <button type="button" onClick={()=>location.reload()} className="text-sm">重新登入</button>}
    </form>
  </main>
}
