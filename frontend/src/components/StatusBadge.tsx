import type { VaultStatus } from '../types'

const MAP: Record<VaultStatus, { label: string; icon: string; cls: string }> = {
  DRAFT: { label: '草稿', icon: '✎', cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30' },
  LOCKED: { label: '封存中', icon: '🔒', cls: 'bg-violet-500/15 text-violet-200 border-violet-400/30' },
  UNLOCKED: { label: '已解鎖', icon: '🔓', cls: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/30' },
  CANCELLED: { label: '已取消', icon: '✕', cls: 'bg-rose-500/15 text-rose-200 border-rose-400/30' },
}

export default function StatusBadge({ status }: { status: VaultStatus }) {
  const s = MAP[status]
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${s.cls}`}>
      <span aria-hidden>{s.icon}</span>
      {s.label}
    </span>
  )
}
