import { useEffect, useState } from 'react'
import { splitCountdown } from '../lib/rules'
import { now } from '../services/api'

function Cell({ value, unit }: { value: number; unit: string }) {
  return (
    <div className="flex min-w-16 flex-col items-center rounded-xl border border-white/10 bg-white/5 px-3 py-2">
      <span className="text-3xl font-semibold tabular-nums text-white">{String(value).padStart(2, '0')}</span>
      <span className="text-xs text-slate-400">{unit}</span>
    </div>
  )
}

export default function Countdown({ target, label = '距離解鎖日期還有' }: { target: number; label?: string }) {
  const [, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000)
    return () => clearInterval(id)
  }, [])

  const remaining = target - now()
  if (remaining <= 0) {
    return <p className="text-sm text-emerald-300">日期條件已到達</p>
  }
  const c = splitCountdown(remaining)
  return (
    <div>
      <p className="mb-2 text-sm text-slate-400">{label}</p>
      <div className="flex flex-wrap gap-2">
        <Cell value={c.days} unit="天" />
        <Cell value={c.hours} unit="時" />
        <Cell value={c.minutes} unit="分" />
        <Cell value={c.seconds} unit="秒" />
      </div>
    </div>
  )
}
