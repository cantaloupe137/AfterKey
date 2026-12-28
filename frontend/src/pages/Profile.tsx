import AvatarEditor, { type ProfileContext } from '../components/AvatarEditor'
import { useEffect, useState } from 'react'
import { Link, useLocation, useOutletContext } from 'react-router-dom'
import { getDisplayName, notifications, saveDisplayName, type Subscription } from '../services/api'
import { useFeedback } from '../components/Feedback'
import { changePassword } from '../services/api'
import { passwordHint, passwordScore } from '../services/accounts'

const field = 'mt-2 block w-full rounded-xl border border-white/15 bg-ink/70 px-4 py-3 text-white outline-none focus:border-cyan-300'
const button = 'primary px-5 py-2.5 text-sm disabled:opacity-50'
const status = { off: '尚未訂閱', pending: '等待信箱確認', active: '已訂閱' }

function EmailSettings() {
  const [sub, setSub] = useState<Subscription>()
  const [busy, setBusy] = useState(true)
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const { notify } = useFeedback()

  async function check(address?: string) {
    setBusy(true)
    setError('')
    try {
      const result = await notifications(address)
      setSub(result)
      if (address && result.state === 'pending') notify('請到信箱確認訂閱。', 'info')
    } catch {
      setError('無法確認訂閱狀態，請稍後更新。')
    } finally { setBusy(false) }
  }

  useEffect(() => {
    let current = true
    notifications().then(result => { if (current) setSub(result) })
      .catch(() => { if (current) setError('無法讀取訂閱狀態，請重新整理。') })
      .finally(() => { if (current) setBusy(false) })
    return () => { current = false }
  }, [])

  return <section id="email" tabIndex={-1} className="scroll-mt-36 glass min-w-0 space-y-5 p-6 sm:p-8">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold text-white">電子郵件通知</h2>
      <span role="status" className={sub?.state === 'active' ? 'text-emerald-300' : 'text-cyan-200'}>
        {sub ? status[sub.state] : busy ? '讀取中…' : '狀態不明'}
      </span>
    </div>
    <p className="text-sm leading-6 text-slate-300">當你是接收者，保管箱解鎖後會寄信提醒你登入下載。信箱不會出現在成員名單中。</p>
    {sub?.state === 'off' && <form className="space-y-4" onSubmit={e => {e.preventDefault(); void check(email.trim())}}>
      <label className="block text-sm">通知信箱
        <input className={field} type="email" autoComplete="email" placeholder="name@example.com" required maxLength={254}
          value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/>
      </label>
      <button className={button} disabled={busy}>寄出訂閱確認信</button>
    </form>}
    {sub?.email && <p className="break-all font-medium text-white">{sub.email}</p>}
    {sub?.state === 'pending' && <p className="text-sm leading-6 text-slate-200">請開啟 AWS 寄來的信，點選「Confirm subscription」，再回來更新狀態。若未收到，請檢查垃圾郵件。</p>}
    {sub?.state === 'active' && <p className="text-sm leading-6 text-slate-300">要停用或更換信箱，請先從通知信底部取消訂閱，再回來更新狀態。</p>}
    {error && <p role="alert" className="text-rose-300">{error}</p>}
    <button className="text-sm text-violet-200 hover:underline" disabled={busy} onClick={()=>void check()}>更新訂閱狀態</button>
  </section>
}

export default function Profile() {
  const {setLabel} = useOutletContext<ProfileContext>()
  const location = useLocation()
  useEffect(() => {
    if (location.hash === '#email') document.getElementById('email')?.focus()
    else window.scrollTo(0,0)
  }, [location])
  const [saved, setSaved] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { notify } = useFeedback()
  useEffect(() => {
    let current = true
    getDisplayName().then(value => {
      if (current) { setSaved(value); setName(value); setLabel(value) }
    }).catch(() => { if (current) setError('無法載入個人資料，請重新整理或再次登入。') })
    return () => { current = false }
  }, [setLabel])

  async function save() {
    setBusy(true)
    setError('')
    try {
      const value = await saveDisplayName(name)
      setName(value)
      setSaved(value)
      setLabel(value)
      notify('已儲存顯示名稱。')
    } catch (err) {
      setError(err instanceof Error && err.name === 'Error' ? err.message : '無法儲存，請稍後重試。')
    } finally { setBusy(false) }
  }

  return <div className="mx-auto max-w-4xl space-y-6">
    <Link to="/" className="text-sm text-violet-200 hover:underline">返回儀表板</Link>
    <h1 className="text-3xl font-semibold text-white">個人設定</h1>
    <div className="grid items-start gap-5 md:grid-cols-2">
      <form className="glass min-w-0 space-y-6 p-6 sm:p-8" onSubmit={e=>{e.preventDefault(); void save()}}>
        <AvatarEditor name={name}/>
        <label className="block text-sm">顯示名稱
          <input autoComplete="nickname" required maxLength={32} className={field} value={name} disabled={busy || !saved}
            onChange={e=>setName(e.target.value)} placeholder={error ? '' : '讀取中…'}/>
          <span className="mt-2 block leading-6 text-slate-400">成員名單會顯示此名稱與登入帳號。請勿填寫信箱或其他私人資料。</span>
        </label>
        {error && <p role="alert" className="text-rose-300">{error}</p>}
        <button className={button} disabled={!saved || busy || !name.trim() || name.trim()===saved}>{busy ? '儲存中…' : '儲存變更'}</button>
      </form>
      <EmailSettings/>
      <PasswordForm/>
    </div>
  </div>
}

function PasswordForm(){
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  return <form className="glass space-y-4 p-6 sm:p-8" onSubmit={async e=>{
    e.preventDefault()
    const form=e.currentTarget, data=new FormData(form), next=String(data.get('next'))
    if(passwordScore(next)<5) return setMessage(passwordHint)
    if(next!==data.get('repeat')) return setMessage('兩次輸入的密碼不同。')
    setBusy(true);setMessage('')
    try {
      await changePassword(String(data.get('current')),next)
      form.reset(); setMessage('密碼已更新。')
    } catch { setMessage('無法更新，請確認目前密碼與新密碼規則。') }
    finally { setBusy(false) }
  }}>
    <h2 className="text-lg font-semibold">修改密碼</h2>
    <p className="text-sm text-slate-300">{passwordHint}</p>
    <label className="block text-sm">目前密碼<input required className={field} type="password" autoComplete="current-password" name="current"/></label>
    <label className="block text-sm">新密碼<input required className={field} type="password" autoComplete="new-password" name="next"/></label>
    <label className="block text-sm">確認新密碼<input required className={field} type="password" autoComplete="new-password" name="repeat"/></label>
    {message && <p role="status">{message}</p>}
    <button disabled={busy} className={button}>更新密碼</button>
  </form>
}
