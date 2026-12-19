import type { VaultEvent } from '../types'
import { formatDate } from '../lib/rules'

export default function EventTimeline({ events }: { events: VaultEvent[] }) {
  const sorted = [...events].sort((a, b) => a.timestamp.localeCompare(b.timestamp))
  return (
    <ol className="relative space-y-3 border-l border-white/10 pl-5">
      {sorted.map((e) => (
        <li key={e.eventId} className="relative">
          <span className="absolute -left-[25px] top-1.5 h-2 w-2 rounded-full bg-cyan-400" />
          <p className="text-sm text-slate-100">{e.description}</p>
          <p className="text-xs text-slate-500">{formatDate(e.timestamp)}</p>
        </li>
      ))}
    </ol>
  )
}
