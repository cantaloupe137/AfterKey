import { Brand, VaultArt } from './components/Midnight'
import { useState, type FormEvent } from 'react'
import { login } from './services/api'
import VerifyEmail from './pages/VerifyEmail'
import { account, passwordHint, passwordScore } from './services/accounts'

const titles = {login:'登入數位保管箱', register:'建立帳號', verify:'驗證電子郵件', forgot:'忘記密碼', reset:'重設密碼', challenge:'設定新密碼'}
const labels = {login:'登入', register:'註冊並寄出驗證碼', verify:'確認驗證碼', forgot:'寄出重設碼', reset:'更新密碼', challenge:'確認並登入'}
type Mode = keyof typeof titles

export default function Login({ onSuccess }: { onSuccess: () => void }) {
  const [mode,setMode] = useState<Mode>(()=>location.pathname==='/verify'?'verify':'login')
  const [user,setUser] = useState<string>(()=>history.state?.pendingUser ?? '')
  const [pass,setPass] = useState('')
  const [challenge,setChallenge] = useState<string>()
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const [busy,setBusy] = useState(false)
  const registering = mode === 'register'
  const verifying = mode === 'verify' || mode === 'reset'
  const newPass = registering || mode === 'reset' || mode === 'challenge'
  const score = passwordScore(pass)
  function go(next:Mode, message='') {
    if(mode==='verify') history.replaceState(null,'/',(history.state?.returnPath || '/')+location.hash)
    setPass(''); setMode(next); setError(''); setNotice(message)
    if(next!=='challenge') setChallenge(undefined)
  }
  function verify(destination?:string) {
    history.replaceState({pendingUser:user.trim(),destination,returnPath:location.pathname+location.search},'', '/verify'+location.hash)
    go('verify')
  }
  async function submit(e:FormEvent<HTMLFormElement>, resend=false) {
    e.preventDefault()
    if(busy) return
    const form = new FormData(e.currentTarget)
    const Username=user.trim(), ConfirmationCode=String(form.get('code') ?? '').trim()
    setBusy(true); setError(''); setNotice('')
    try {
      if (!Username) throw new Error('請填寫帳號。')
      if (resend) {
        await account('ForgotPassword',{Username})
        setNotice('已申請重寄，請查看信箱與垃圾郵件。')
        return
      }
      if (newPass && score<5) throw new Error(passwordHint)
      if (newPass && pass!==form.get('repeat')) throw new Error('兩次輸入的密碼不同。')
      if (registering) {
        const name=String(form.get('display')).trim()
        if(!name || /\p{C}/u.test(name)) throw new Error('請填寫有效的顯示名稱。')
        const result=await account('SignUp',{Username,Password:pass,UserAttributes:[
          {Name:'name',Value:name},{Name:'email',Value:String(form.get('email')).trim().toLowerCase()}]})
        if(result.UserConfirmed) go('login','帳號已確認，請登入。')
        else verify(result.CodeDeliveryDetails?.Destination)
      } else if(mode==='forgot') {
        await account('ForgotPassword',{Username})
        go('reset','若此帳號已驗證信箱，請查看重設碼。')
      } else if(mode==='reset') {
        await account('ConfirmForgotPassword',{Username,ConfirmationCode,Password:pass})
        go('login','密碼已更新，請重新登入。')
      } else {
        const next=await login(Username,pass,challenge)
        if(next){setChallenge(next);go('challenge')}
        else onSuccess()
      }
    } catch(err) {
      if(err instanceof Error && err.message==='UserNotConfirmedException') verify()
      else setError(err instanceof Error && err.name==='Error' ? err.message : '連線失敗，請稍後再試。')
    } finally { setBusy(false) }
  }
  const input='mt-1.5 block w-full rounded-xl border border-white/15 px-4 py-2.5 text-white outline-none focus:border-cyan-300'
  if(mode==='verify') return <VerifyEmail user={user} setUser={setUser}
    finish={done=>go('login',done?'信箱驗證完成，請使用帳號登入。':'')}/>
  return <main className="login-wrap">
    <section className="login-art">
      <Brand /><VaultArt />
      <h2>封存此刻，交給未來。</h2>
      <p>由你決定，誰能在什麼時候開啟檔案。</p>
    </section>
    <form key={mode} onSubmit={e=>submit(e,(e.nativeEvent as SubmitEvent).submitter?.id==='resend')} className="glass login-form space-y-4">
      <p className="eyebrow">DIGITALWILL &nbsp; / &nbsp; ACCOUNT</p>
      <h1 className="text-2xl font-semibold text-white">{titles[mode]}</h1>
      <p className="text-sm leading-6 text-slate-300">{mode==='forgot'?'請輸入登入帳號。未綁定已驗證信箱的課堂帳號請聯絡管理員。':location.hash.startsWith('#invite=')?'你收到一份邀請，請使用受邀信箱註冊或登入。':'課堂展示環境僅供測試，請勿存放私人資料。'}</p>
      <fieldset disabled={busy} className="space-y-3 text-sm">
        <label className="block">帳號<input required autoComplete="username" disabled={!!challenge} value={user} onChange={e=>setUser(e.target.value)} className={input}
          pattern={registering?'[A-Za-z0-9_\\-]{3,32}':undefined} placeholder={registering?'3–32 個英數字、底線或連字號':'輸入帳號'}/></label>
        {registering && <>
          <label className="block">顯示名稱<input name="display" required maxLength={32} autoComplete="nickname" className={input}/></label>
          <label className="block">電子郵件<input name="email" required type="email" autoComplete="email" maxLength={254} className={input}/></label>
        </>}
        {verifying && <label className="block">信箱驗證碼<input required name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" className={input}/></label>}
        {(mode==='login'||newPass) && <label className="block">{newPass?'新密碼':'密碼'}<input required type="password" autoComplete={newPass?'new-password':'current-password'} value={pass} onChange={e=>setPass(e.target.value)} className={input}/></label>}
        {newPass && <>
          <div className="flex gap-1">{[1,2,3,4,5].map(n=><span key={n} className={'h-1 flex-1 rounded '+(score<n?'bg-white/10':score===5?'bg-emerald-300':'bg-violet-400')}/>)}</div>
          <p className="text-xs leading-5 text-slate-300">{passwordHint}</p>
          <label className="block">確認密碼<input name="repeat" required type="password" autoComplete="new-password" className={input}/></label>
        </>}
        {error && <p role="alert" className="text-rose-300">{error}</p>}
        {notice && <p role="status" className="text-cyan-200">{notice}</p>}
        <button className="primary w-full py-3">{busy?'處理中…':labels[mode]}</button>
        <div className="flex flex-wrap justify-between gap-3 pt-1 text-violet-200">
          {mode==='login'?<>
            <button type="button" onClick={()=>go('register')}>註冊新帳號</button>
            <button type="button" onClick={()=>go('forgot')}>忘記密碼？</button>
          </>:<button type="button" onClick={()=>go('login')}>← 返回登入</button>}
          {verifying && <button id="resend" type="submit" formNoValidate>重寄驗證碼</button>}
        </div>
      </fieldset>
    </form>
  </main>
}
