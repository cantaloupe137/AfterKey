import { useState } from 'react'
import type { VaultEvent, VaultMember } from '../types'

const filters = ['全部', '簽到與授權', '檔案', '保管箱']
function category(type: string) {
  if (['BACKUP_ACTIVE','EMERGENCY','APPROVED', 'CHECK_IN', 'MEMBER_CHECK_IN'].includes(type)) return 1
  if (['RECEIVED','FILE_UPLOADED', 'DOWNLOAD_LINK'].includes(type)) return 2
  return 3
}

export default function EventTimeline({ events, members }: { events: VaultEvent[]; members: VaultMember[] }) {
  const [filter, setFilter] = useState(0)
  const [limit, setLimit] = useState(8)
  const items = events.filter(e => !filter || category(e.eventType) === filter)
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp) || b.eventId.localeCompare(a.eventId))
  return (
    <>
      <div className="mb-5 flex flex-wrap gap-2">
        {filters.map((name, i) => <button key={name} type="button" aria-pressed={filter === i}
          onClick={() => { setFilter(i); setLimit(8) }}
          className={'rounded-full px-3 py-1.5 text-sm ' + (filter === i ? 'bg-violet-500/25 text-violet-100' : 'text-slate-400 hover:bg-white/10')}>
          {name}
        </button>)}
      </div>
      {!items.length && <p className="text-sm text-slate-400">尚無這類紀錄</p>}
      <ol className="ml-2 space-y-5 border-l border-violet-300/20 pl-5">
        {items.slice(0, limit).map(e => {
          const actor = members.find(m => m.userId === e.userId)?.name
          const tone = e.eventType === 'UNLOCKED' ? 'bg-emerald-300' : category(e.eventType) === 1 ? 'bg-cyan-300' : 'bg-violet-400'
          return <li key={e.eventId} className="relative">
            <span className={'absolute -left-[25px] top-1.5 h-2 w-2 rounded-full ring-4 ring-violet-400/10 ' + tone} />
            <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
              <p className="break-words text-sm text-slate-100">{actor && <span className="mr-2 text-violet-200">{actor}</span>}
                {actor && e.eventType === 'APPROVED' ? '同意解鎖' : e.description}</p>
              <time dateTime={e.timestamp} className="text-xs tabular-nums text-slate-400">{new Date(e.timestamp).toLocaleString('zh-TW', {hour12:false})}</time>
            </div>
            {e.eventType === 'DOWNLOAD_LINK' && <p className="mt-1 text-xs text-slate-400">此紀錄僅表示已核發連結，無法確認檔案是否已儲存。</p>}
          </li>
        })}
      </ol>
      {items.length > limit && <button type="button" className="mt-4 text-sm text-violet-200" onClick={() => setLimit(limit + 8)}>查看更早的紀錄</button>}
    </>
  )
}
