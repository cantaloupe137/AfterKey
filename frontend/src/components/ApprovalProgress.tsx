export default function ApprovalProgress({ approved, required }: { approved: number; required: number }) {
  const pct = Math.min(100, Math.round((approved / Math.max(required, 1)) * 100))
  const done = approved >= required
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs text-slate-400">
        <span>同意進度</span>
        <span className={done ? 'text-emerald-300' : ''}>
          {approved} / {required}
        </span>
      </div>
      <div
        className="h-2.5 overflow-hidden rounded-full bg-white/10"
        role="progressbar"
        aria-valuenow={approved}
        aria-valuemin={0}
        aria-valuemax={required}
      >
        <div
          className={`h-full rounded-full transition-all duration-500 ${done ? 'bg-emerald-400' : 'bg-gradient-to-r from-violet-500 to-cyan-400'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
