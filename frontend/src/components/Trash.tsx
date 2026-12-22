import { useState } from 'react'
import { lifecycle, listTrash, type TrashItem } from '../services/api'
import { useApi } from '../services/useApi'
import { formatDate } from '../lib/rules'
import StatusBadge from './StatusBadge'

export default function Trash() {
  const { data, loading, error } = useApi(listTrash)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  async function apply(v: TrashItem, op: 'restore' | 'purge') {
    const purge = op === 'purge'
    if (!confirm(purge
      ? '永久刪除「'+v.title+'」及全部檔案？此操作無法復原。'
      : '還原「'+v.title+'」並恢復原狀態？若已符合條件，可能立即解鎖或恢復下載。')) return
    setBusy(true)
    try {
      await lifecycle(v.vaultId,op,v.deletedAt)
      setNotice(purge ? '已排入永久清除，無法再還原。' : '已還原，可回到保管箱清單查看。')
    } catch (e) { setNotice(e instanceof Error ? e.message : '操作失敗') }
    finally { setBusy(false) }
  }
  return <section className="glass space-y-4 p-5">
    <p className="text-sm text-slate-300">僅顯示你建立的保管箱。移入後暫停交付，30 天後自動永久刪除。還原時會恢復原狀態與原期限。</p>
    <p role="status" className="text-sm text-cyan-200">{error || notice || (loading ? '載入中…' : '')}</p>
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
