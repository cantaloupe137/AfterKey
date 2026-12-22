import { useFeedback } from './Feedback'
import { useState } from 'react'
import { lifecycle, listTrash, type TrashItem } from '../services/api'
import { useApi } from '../services/useApi'
import { formatDate } from '../lib/rules'
import StatusBadge from './StatusBadge'

export default function Trash() {
  const { ask, notify } = useFeedback()
  const { data, loading, error } = useApi(listTrash)
  const [busy, setBusy] = useState(false)
  async function apply(v: TrashItem, op: 'restore' | 'purge') {
    const purge = op === 'purge'
    if (!await ask(purge ? {
      title:'永久刪除「'+v.title+'」？', detail:'全部附件及相關紀錄都將清除，確認後無法還原。',
      action:'永久刪除', tone:'danger',
    } : {
      title:'還原「'+v.title+'」？', detail:'將恢復原本的保管箱狀態與期限。若已符合條件，可能立即解鎖或恢復下載。',
      action:'還原保管箱',
    })) return
    setBusy(true)
    try {
      await lifecycle(v.vaultId,op,v.deletedAt)
      notify(purge ? '已排入永久清除，無法再還原。' : '已還原，可回到保管箱清單查看。')
    } catch (e) { notify(e instanceof Error ? e.message : '操作失敗','danger') }
    finally { setBusy(false) }
  }
  return <section className="glass space-y-4 p-5">
    <p className="text-sm text-slate-300">僅顯示你建立的保管箱。移入後暫停交付，30 天後自動永久刪除。還原時會恢復原狀態與原期限。</p>
    <p role="status" className="text-sm text-cyan-200">{error || (loading ? '載入中…' : '')}</p>
    {data?.length === 0 && <p className="py-6 text-center text-slate-400">回收桶是空的</p>}
    {data?.map(v => <div key={v.vaultId} className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-4">
      <div className="min-w-0">
        <h3 className="flex flex-wrap items-center gap-2 font-medium">{v.title}<StatusBadge status={v.previousStatus}/></h3>
        <p className="mt-2 text-xs text-slate-300">移入於 {formatDate(v.deletedAt)} · 永久刪除於 {formatDate(v.purgeAt)}</p>
      </div>
      <div className="flex gap-3 text-sm">
        <button className="primary px-4 py-2" disabled={busy || Date.parse(v.purgeAt)<=Date.now()} onClick={()=>apply(v,'restore')}>還原</button>
        <button className="rounded-lg border border-rose-400/40 px-3 text-rose-200" disabled={busy} onClick={()=>apply(v,'purge')}>永久刪除</button>
      </div>
    </div>)}
  </section>
}
