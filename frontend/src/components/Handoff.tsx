import { useState } from 'react'
import type { Handoff, Vault, VaultMember } from '../types'
import { checkIn, me, receive, refreshVaults } from '../services/api'
import { useFeedback } from './Feedback'
import { formatDate } from '../lib/rules'
import { confirmations } from '../lib/checkins'

type Member = Pick<VaultMember,'name'|'userId'|'canApprove'|'isRecipient'>
type Props = {value:Handoff; change:(next:Handoff)=>void; members:Member[]; inactivity:boolean; legacy?:boolean}
const field='mt-2 block w-full rounded-lg border border-white/15 bg-slate-900 px-3 py-2 text-white'
export function Settings({value,change,members,inactivity,legacy}:Props){
  function choice(key:'contact'|'primary'|'backup',label:string,options:Member[]){
    return <label className="block min-w-0">{label}
      <select className={field} value={value[key]??''} onChange={e=>change({...value,[key]:e.target.value})}>
        <option value="">不指定</option>
        {options.map(m=><option key={m.userId} value={m.userId}>{m.name}</option>)}
      </select>
    </label>
  }
  return <div className="space-y-4 text-sm text-slate-200">
    <h2 className="text-base font-semibold text-white">交付與保存設定</h2>
    <div className="grid gap-4 sm:grid-cols-2">
      <label>解鎖後保存期限
        <select className={field} value={value.keepDays||0} onChange={e=>change({...value,keepDays:Number(e.target.value)})}>
          <option value={0}>永久保存</option>
          {[7,30,90].map(d=><option key={d} value={d}>{d} 天後移至回收桶</option>)}
        </select>
      </label>
      {choice('contact','緊急聯絡人',members)}
    </div>
    {!!value.keepDays && <p className="text-amber-200">從解鎖開始計時，即使尚未收件也會到期。移入回收桶 30 天後永久刪除，還原後改為永久保存。</p>}
    <p className="text-xs leading-5 text-slate-400">選擇緊急聯絡人後，擁有者逾期未確認時會發出站內通知。已完成通知訂閱者另有電子郵件提醒。</p>
    {!legacy && <details open={!!(value.primary||value.backup)} className="rounded-xl border border-white/10 p-4">
      <summary className="cursor-pointer font-medium text-violet-200">備援接收者{value.backup?' · 已指定':''}</summary>
      <p className="my-3 text-xs leading-5 text-slate-300">先在成員名單勾選兩人。原接收者僅勾「接收者」，備援者不勾任何權限。封存後原接收者連續 90 天未簽到，再經 24 小時緩衝，接收權會轉給備援者。切換後須由備援者簽到。</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {choice('primary','原接收者',members.filter(m=>m.isRecipient&&!m.canApprove))}
        {choice('backup','備援成員',members.filter(m=>!m.isRecipient&&!m.canApprove))}
      </div>
    </details>}
    <label className="flex items-center gap-2 text-violet-200"><input type="checkbox" checked={!!value.demo} onChange={e=>change({...value,demo:e.target.checked})}/>展示模式 · 以分鐘計算擁有者失聯時間</label>
    {!inactivity && (value.demo||value.contact) && <p className="text-amber-200">請在解鎖條件加入「擁有者未確認」。</p>}
    {value.demo && <p className="rounded-lg bg-amber-400/10 p-3 leading-6 text-amber-200">會實際交付檔案，請只放測試資料。設定 1 分鐘再加 1 分鐘緩衝，約 2 至 3 分鐘後檢查解鎖。其他條件與保存期限照常計算。</p>}
  </div>
}

export function Summary({v}:{v:Vault}){
  const cfg=v.handoff
  const name=(id?:string)=>v.members.find(m=>m.userId===id)?.name
  if(!cfg)return null
  return <div className="mt-4 flex flex-wrap gap-3 text-sm text-cyan-200">
    {cfg.demo && <strong className="text-amber-200">展示模式 · 分鐘計時，實際交付</strong>}
    {cfg.primary && <span>備援交付　{name(cfg.primary)} → {name(cfg.backup)}（未簽到 90 天＋24 小時）</span>}
    {cfg.contact && <span>緊急聯絡人　{name(cfg.contact)}</span>}
    {!!cfg.keepDays && <span>{v.expiresAt?formatDate(v.expiresAt):'解鎖 '+cfg.keepDays+' 天後'} 移至回收桶</span>}
  </div>
}

export function Receipts({v,compact=false}:{v:Vault;compact?:boolean}){
  const [busy,setBusy]=useState(false)
  const {ask,notify}=useFeedback()
  const recipients=v.members.filter(m=>m.isRecipient)
  const mine=recipients.find(m=>m.userId===me())
  if(v.status!=='UNLOCKED') return null
  async function confirm(){
    if(!await ask({title:'確認已收到這份交付？',detail:'請先確認已取得需要的檔案或留言。收件時間將記錄在時間軸中。',action:'確認收件',tone:'warning'}))return
    setBusy(true)
    try{await receive(v.vaultId,v.unlockedAt);notify('已確認收件。')}
    catch{notify('無法確認收件，請重新整理後查看狀態。','info')}
    finally{setBusy(false)}
  }
  return <div className="space-y-3 border-t border-white/10 p-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <strong>收件確認　{recipients.filter(m=>m.receivedAt).length} / {recipients.length}</strong>
      {mine && (mine.receivedAt?<span className="text-emerald-300">已確認收件</span>:<button className="primary px-4 py-2" disabled={busy} onClick={confirm}>我已確認收件</button>)}
    </div>
    {!compact && recipients.map(m=><p className="flex justify-between gap-3 text-slate-300" key={m.userId}><span className="break-all">{m.name}</span><span>{m.receivedAt?formatDate(m.receivedAt):'尚未確認'}</span></p>)}
  </div>
}

export function AllChecks({vaults}:{vaults:Vault[]}){
  const {ask,notify}=useFeedback()
  const [busy,setBusy]=useState(false)
  const targets=vaults.filter(v=>v.status==='LOCKED'&&v.ownerId!==me()&&v.checkInMembers?.includes(me()))
  if(!targets.length)return null
  const due=targets.filter(v=>confirmations(v).some(c=>c.id===me()&&!c.valid)).length
  async function run(){
    if(!await ask({title:'更新全部 '+targets.length+' 個保管箱的簽到？',detail:'包含已隱藏的保管箱。若其他條件已符合，可能立即解鎖。此操作不投票，也不重設你建立的保管箱計時。',action:'全部簽到',tone:'warning'}))return
    setBusy(true)
    let failed=0
    try{
      for(const v of targets){
        try{await checkIn(v.vaultId,v.revision,true)}catch{failed++}
      }
      notify('已完成 '+(targets.length-failed)+' 個簽到。'+(failed?failed+' 個失敗，請個別確認。':''),'info')
    }finally{refreshVaults();setBusy(false)}
  }
  return <section className="glass flex flex-wrap items-center justify-between gap-4 p-5">
    <div><h2 className="font-semibold">成員簽到　{targets.length-due} / {targets.length}</h2>
      <p className="mt-1 text-sm text-slate-300">每次有效 30 天，包含已隱藏的封存保管箱。</p></div>
    <button disabled={busy} onClick={run} className="primary px-5 py-2 text-sm">{busy?'簽到中…':'全部簽到'}</button>
  </section>
}
