import { useFeedback } from './Feedback'
import { useState, useSyncExternalStore } from 'react'
import { advanceClock, getClockOffset, getVersion, now, resetMock, subscribe } from '../services/mockApi'
import { formatDate } from '../lib/rules'

const DAY = 86_400_000

const STEPS: Array<{ label: string; ms: number }> = [
  { label: '+1 小時', ms: 3_600_000 },
  { label: '+1 天', ms: DAY },
  { label: '+30 天', ms: 30 * DAY },
  { label: '+1 年', ms: 365 * DAY },
]

/** 展示用「模擬時間控制台」：只影響本機假資料，不影響真實系統。 */
export default function SimClock() {
  const { ask } = useFeedback()
  const [open, setOpen] = useState(false)
  useSyncExternalStore(subscribe, getVersion)
  const offsetDays = Math.round(getClockOffset() / DAY)

  return (
    <div className="fixed bottom-4 right-4 z-50">
      {open ? (
        <div className="glass w-72 p-4 shadow-2xl">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-medium text-white">模擬時間控制台</p>
            <button onClick={() => setOpen(false)} className="text-slate-400 hover:text-white" aria-label="收合">
              ✕
            </button>
          </div>
          <p className="mb-1 text-xs text-slate-400">目前時間</p>
          <p className="mb-1 text-sm tabular-nums text-cyan-200">{formatDate(now())}</p>
          <p className="mb-3 text-xs text-slate-500">{offsetDays === 0 ? '使用真實時間' : `已快轉 ${offsetDays} 天`}</p>
          <div className="mb-3 grid grid-cols-2 gap-2">
            {STEPS.map((s) => (
              <button
                key={s.label}
                onClick={() => advanceClock(s.ms)}
                className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-xs text-slate-200 hover:bg-white/10"
              >
                {s.label}
              </button>
            ))}
          </div>
          <button
            onClick={async () => {
              if (await ask({title:'重設假資料？',detail:'將清除所有假資料並回到初始狀態。',action:'重設',tone:'danger'})) resetMock()
            }}
            className="w-full rounded-lg border border-rose-400/30 px-2 py-1.5 text-xs text-rose-200 hover:bg-rose-500/10"
          >
            重設假資料
          </button>
        </div>
      ) : (
        <button
          onClick={() => setOpen(true)}
          className="glass flex items-center gap-2 px-3 py-2 text-xs text-cyan-200 shadow-xl hover:bg-slate-900/80"
        >
          ⏱ 模擬時間{offsetDays !== 0 && `（+${offsetDays} 天）`}
        </button>
      )}
    </div>
  )
}
