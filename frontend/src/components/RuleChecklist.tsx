import type { LeafStatus } from '../lib/rules'

export default function RuleChecklist({ leaves, operator }: { leaves: LeafStatus[]; operator: 'AND' | 'OR' | null }) {
  return (
    <div>
      <p className="mb-2 text-xs text-slate-400">
        {operator === 'OR' ? '符合以下任一條件即解鎖' : '需同時符合以下所有條件'}
      </p>
      <ul className="space-y-2">
        {leaves.map((l, i) => (
          <li
            key={i}
            className={`flex items-start gap-3 rounded-xl border px-3 py-2.5 ${
              l.met ? 'border-emerald-400/30 bg-emerald-500/10' : 'border-white/10 bg-white/5'
            }`}
          >
            <span className={`mt-0.5 text-lg leading-none ${l.met ? 'text-emerald-300' : 'text-slate-500'}`} aria-hidden>
              {l.met ? '●' : '○'}
            </span>
            <div>
              <p className="text-sm text-slate-100">{l.title}</p>
              <p className={`text-xs ${l.met ? 'text-emerald-300' : 'text-slate-400'}`}>{l.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
