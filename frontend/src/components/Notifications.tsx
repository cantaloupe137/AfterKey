import { useFeedback } from './Feedback'
import { useState } from 'react'
import { notifications } from '../services/api'

export default function Notifications() {
  const { notify } = useFeedback()
  const [open,setOpen]=useState(false)
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  async function update(email?:string) {
    setBusy(true)
    try {
      const {state}=await notifications(email)
      if (email) notify(state === 'active' ? '已訂閱解鎖通知。' : '請到信箱確認訂閱。', 'info')
      setMessage({off:'尚未訂閱',pending:'等待確認，請到信箱點選 Confirm subscription。',active:'已訂閱。可從通知信底部取消訂閱。'}[state])
    } catch(e) { setMessage(String(e)) }
    finally { setBusy(false) }
  }
  return <div className="relative">
    <button className="text-sm text-cyan-200" onClick={()=>{setOpen(!open); if(!open) void update()}}>通知設定</button>
    {open && <form className="fixed inset-x-3 top-28 mx-auto max-w-sm space-y-4 rounded-xl border border-white/20 bg-slate-950 p-5 text-sm shadow-xl" onSubmit={e=>{
      e.preventDefault()
      void update(String(new FormData(e.currentTarget).get('email')).trim())
    }}>
      <div className="flex justify-between"><strong>我的解鎖通知</strong><button type="button" onClick={()=>setOpen(false)}>關閉</button></div>
      <p>僅在你是接收者時通知。請用獲准的課堂測試信箱，確認信由 AWS SNS 寄出。</p>
      <p className="text-cyan-200" role="status">{message}</p>
      {message==='尚未訂閱' && <>
        <input required name="email" type="email" placeholder="測試信箱" aria-label="測試信箱" className="w-full rounded-lg bg-slate-800 p-3"/>
        <button disabled={busy} className="rounded-lg bg-violet-600 px-4 py-2">寄出訂閱確認信</button>
      </>}
      <button type="button" disabled={busy} className="ml-2" onClick={()=>void update()}>更新狀態</button>
    </form>}
  </div>
}
