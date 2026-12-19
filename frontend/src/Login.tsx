import { useState, type FormEvent } from 'react'
import { login } from './services/api'

export default function Login() {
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
      else location.reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : '無法登入')
    } finally { setBusy(false) }
  }
  const input = 'mt-2 block w-full rounded-xl border border-white/15 bg-ink/70 px-4 py-3 text-white focus:border-cyan-300 outline-none'
  return <main className="grid min-h-screen place-items-center p-5">
    <div className="starfield"/>
    <form onSubmit={submit} className="glass w-full max-w-sm space-y-5 p-8">
      <p className="text-xl font-semibold text-cyan-200">🗝️ AfterKey</p>
      <h1 className="text-2xl font-semibold text-white">{challenge ? '設定新密碼' : '登入數位保管箱'}</h1>
      <p className="text-sm leading-6 text-slate-300">{challenge ? '至少 8 碼，包含大小寫英文字母、數字及符號。' : '請使用小組帳號登入。課堂展示環境僅供測試，請勿存放私人資料。'}</p>
      <label className="block text-sm">帳號<input required autoComplete="username" disabled={!!challenge} value={user} onChange={e=>setUser(e.target.value)} className={input}/></label>
      <label className="block text-sm">{challenge ? '新密碼' : '密碼'}<input key={challenge?'new':'current'} required type="password" autoComplete={challenge?'new-password':'current-password'} value={pass} onChange={e=>setPass(e.target.value)} className={input}/></label>
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      <button disabled={busy} className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 py-3 font-semibold text-white disabled:opacity-60">{busy ? '驗證中…' : challenge ? '確認並登入' : '登入'}</button>
      {challenge && <button type="button" onClick={()=>location.reload()} className="text-sm">重新登入</button>}
    </form>
  </main>
}
