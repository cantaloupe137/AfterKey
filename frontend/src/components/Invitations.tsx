import { useState } from 'react'
import { invitation, username } from '../services/api'
import type { Vault } from '../types'

function gmailDraft(email:string,url:string){
  const query=new URLSearchParams({view:'cm',fs:'1',to:email,su:'DigitalWill 保管箱邀請',
    body:'你收到一份 DigitalWill 保管箱邀請。請在 7 天內使用收到此信的信箱註冊或登入，並按「接受邀請」。\n\n'+url+'\n\n請勿轉傳此連結。若不認識邀請者，請忽略此信。'})
  return 'https://mail.google.com/mail/?'+query
}

export function InvitePanel({vault}:{vault:Vault}) {
  const [busy,setBusy] = useState(false)
  const [link,setLink] = useState<{url:string;email:string}>()
  const [info,setInfo] = useState('')
  const [email,setEmail] = useState('')
  const [approve,setApprove] = useState(false)
  async function change(id?:string){
    if(busy)return
    setBusy(true);setInfo('')
    // Reserve a tab during the user gesture so popup blockers do not break fallback.
    let tab:Window|null=null
    try {
      if(!id){
        tab=window.open('about:blank','_blank')
        if(tab){
          tab.opener=null
          tab.document.title='DigitalWill 邀請'
          tab.document.body.textContent='正在準備邀請信，請稍候…'
        }
      }
      const address=email.trim().toLowerCase()
      const result=await invitation(vault.vaultId,id?{action:'revoke',id}:{action:'create',email:address,canApprove:approve,sendEmail:true})
      if(id) {
        setLink(current=>current?.email===vault.invitations?.find(i=>i.id===id)?.email?undefined:current)
        setInfo('已撤銷邀請。')
        return
      }
      setEmail('');setApprove(false)
      if(result.delivery==='sns') {
        setLink(undefined)
        setInfo('邀請信已送交 SNS 寄往 '+address+'，請等待對方接受。')
      } else if(result.token) {
        const url=location.origin+'/#invite='+vault.vaultId+'.'+result.token
        setLink({email:address,url})
        if(result.delivery==='unknown'){
          setInfo('無法確認 SNS 寄送結果，請先確認對方是否收到，再決定是否使用 Gmail 補寄。')
        } else if(tab && !tab.closed){
          tab.location.replace(gmailDraft(address,url))
          tab=null
          setInfo('已開啟 Gmail 草稿，請確認收件人並按「傳送」。')
        } else setInfo('未自動寄出。請按下方「用 Gmail 寄送」開啟草稿。')
      }
    } catch(e) {setInfo(e instanceof Error ? e.message : '操作失敗')}
    finally {tab?.close();setBusy(false)}
  }
  return <section className="glass space-y-4 p-5 text-sm">
    <h2 className="text-base font-semibold">邀請接收者</h2>
    <p className="leading-6 text-slate-300">已確認訂閱通知的信箱會由 SNS 寄送，其他信箱會開啟 Gmail 草稿，請再按「傳送」。連結有效 7 天，須用受邀信箱驗證。封存、取消或移至回收桶會讓未接受的邀請失效。</p>
    <form className="flex flex-wrap items-center gap-3" onSubmit={e=>{e.preventDefault();void change()}}>
      <input aria-label="受邀信箱" required type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}
        className="min-w-0 flex-auto rounded-xl border border-white/15 bg-slate-950/50 px-4 py-3" placeholder="接收者的電子郵件"/>
      <label><input type="checkbox" checked={approve} onChange={e=>setApprove(e.target.checked)}/> 同時授予同意權</label>
      <button disabled={busy} className="primary px-4 py-2">{busy?'處理中…':'寄送邀請'}</button>
    </form>
    {link && vault.invitations?.some(i=>i.email===link.email) && <div className="space-y-3 rounded-xl bg-violet-500/10 p-4">
      <p className="break-all">收件人　{link.email}。離開此頁後需撤銷再建立才能取得新連結。</p>
      <input readOnly aria-label="邀請連結" value={link.url} onFocus={e=>e.target.select()} className="w-full rounded-lg bg-slate-950/50 p-2"/>
      <div className="flex flex-wrap gap-4 text-cyan-200">
        <a href={gmailDraft(link.email,link.url)} target="_blank" rel="noopener noreferrer">用 Gmail 寄送</a>
        <a href={'mailto:'+encodeURIComponent(link.email).replace('%40','@')+'?subject='+encodeURIComponent('DigitalWill 保管箱邀請')+'&body='+encodeURIComponent('請在 7 天內使用此信箱註冊或登入，並接受保管箱邀請。\n'+link.url)}>開啟郵件程式</a>
        <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(link.url);setInfo('已複製邀請連結。')}catch{setInfo('請選取上方連結手動複製。')}}}>複製連結</button>
      </div>
    </div>}
    {info && <p role="status" className="break-all text-cyan-200">{info}</p>}
    {vault.invitations?.map(i=><div key={i.id} className="flex flex-wrap justify-between gap-2 border-t border-white/10 pt-3">
      <span className="break-all">{i.email} · 等待接受{i.canApprove?' · 有同意權':''}</span>
      <button type="button" disabled={busy} className="text-rose-200" onClick={()=>change(i.id)}>撤銷邀請</button>
    </div>)}
  </section>
}

export function AcceptInvite({vid,token}:{vid:string;token:string}){
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function accept(){
    setBusy(true)
    try {
      await invitation(vid,{action:'accept',token})
      location.replace('/vaults/'+vid)
    }catch(e){setError(e instanceof Error?e.message:'無法加入');setBusy(false)}
  }
  return <main className="mx-auto max-w-lg p-5 pt-24">
    <section className="glass space-y-5 p-7">
      <p className="eyebrow">DIGITALWILL &nbsp; / &nbsp; INVITATION</p>
      <h1 className="text-xl font-semibold">加入保管箱</h1>
      <p className="break-all leading-7 text-slate-300">你將以 {username()} 加入，其他成員會看到你的帳號與顯示名稱。請先確認邀請來自信任的人。接受邀請不會自動簽到或同意解鎖。</p>
      {error && <p role="alert" className="text-rose-200">{error}</p>}
      <button disabled={busy} className="primary px-5 py-3" onClick={accept}>接受邀請</button>
      <a href="/" className="ml-5 text-violet-200">暫不加入</a>
      <button className="block text-sm text-cyan-200" onClick={()=>{sessionStorage.removeItem('afterkey.session');location.reload()}}>切換帳號</button>
    </section>
  </main>
}
