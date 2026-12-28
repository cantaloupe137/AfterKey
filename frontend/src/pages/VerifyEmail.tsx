import { useState } from 'react'
import { Brand } from '../components/Midnight'
import { account } from '../services/accounts'

type Props = {user:string; setUser:(name:string)=>void; finish:(done:boolean)=>void}

export default function VerifyEmail({user,setUser,finish}:Props) {
  const [destination,setDestination] = useState<string>(history.state?.destination || '')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const [code,setCode] = useState('')
  async function confirm(resend:boolean) {
    const Username = user.trim()
    if(busy) return
    if(!Username) return setError('請輸入註冊時使用的帳號。')
    setBusy(true);setError('');setNotice('')
    try {
      if(resend) {
        const data = await account('ResendConfirmationCode',{Username})
        const address = data.CodeDeliveryDetails?.Destination || ''
        history.replaceState({...history.state,pendingUser:Username,destination:address},'')
        setDestination(address);setCode('')
        setNotice('已申請重寄，請使用最新一封信中的驗證碼。')
      } else {
        await account('ConfirmSignUp',{Username,ConfirmationCode:code})
        finish(true)
      }
    } catch(e) {
      setError(e instanceof Error && e.name==='Error' ? e.message : '連線失敗，請稍後再試。')
    } finally { setBusy(false) }
  }
  return <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-7 px-5 py-10">
    <div className="flex justify-center"><Brand/></div>
    <form className="glass login-form space-y-5" onSubmit={e=>{e.preventDefault();void confirm(false)}}>
      <div className="flex items-center gap-3">
        <span className="rounded-2xl border border-violet-300/20 bg-violet-400/15 p-3 text-violet-200">
          <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="m3 6 9 7 9-7"/></svg>
        </span>
        <div><p className="eyebrow">DIGITALWILL &nbsp; / &nbsp; 02</p>
          <h1 className="mt-1 text-2xl font-semibold text-white">驗證電子郵件</h1></div>
      </div>
      <p className="break-words text-sm leading-6 text-slate-300">
        {destination?<>驗證碼已寄至 <strong className="text-cyan-200">{destination}</strong>。</>:'請查看註冊信箱。'}
        輸入信中的 6 位數驗證碼，即可完成帳號驗證。
      </p>
      <fieldset disabled={busy} className="space-y-4 text-sm">
        <label className="block">註冊帳號
          <input required autoComplete="username" value={user} readOnly={!!history.state?.pendingUser}
            className="mt-2 block w-full rounded-xl border border-white/10 px-4 py-3 text-slate-200"
            onChange={e=>setUser(e.target.value)}/>
        </label>
        <label className="block">信箱驗證碼
          <input required autoFocus={!!user} autoComplete="one-time-code" inputMode="numeric" maxLength={6}
            pattern="[0-9]{6}" value={code} placeholder="000000" onChange={e=>setCode(e.target.value.replace(/[^0-9]/g,''))}
            className="mt-2 block w-full rounded-xl border border-white/20 py-3 text-center text-2xl tracking-[.32em] text-white outline-none focus:border-cyan-300"/>
        </label>
        {error && <p role="alert" className="text-rose-300">{error}</p>}
        {notice && <p role="status" className="text-cyan-200">{notice}</p>}
        <button className="primary w-full py-3">{busy?'處理中…':'確認驗證碼'}</button>
        <p className="leading-6 text-slate-400">沒收到信？請先檢查垃圾郵件，或
          <button type="button" className="ml-1 text-cyan-200" onClick={()=>confirm(true)}>重寄驗證碼</button>。</p>
        <button type="button" className="text-violet-200" onClick={()=>finish(false)}>← 返回登入</button>
      </fieldset>
    </form>
  </main>
}
