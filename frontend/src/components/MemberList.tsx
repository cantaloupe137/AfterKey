import type { VaultMember } from '../types'
import { formatDate } from '../lib/rules'

export default function MemberList({ members, ownerId }: { members: VaultMember[]; ownerId: string }) {
  return (
    <ul className="divide-y divide-white/5">
      {members.map((m) => (
        <li key={m.userId} className="flex items-center justify-between gap-3 py-2.5">
          <div className="flex items-center gap-3">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                !m.canApprove ? 'bg-slate-700' : m.approved ? 'bg-emerald-400' : 'bg-slate-500'
              }`}
            />
            <div>
              <p className="text-sm text-slate-100">
                <span className="break-all">{m.name}</span>
                {m.userId === ownerId && <span className="ml-2 rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] text-violet-200">擁有者</span>}
              </p>
              <p className="text-xs text-slate-500">
                {[m.canApprove ? '有同意權' : null, m.isRecipient ? '接收者' : null].filter(Boolean).join('・') || '僅成員'}
              </p>
            </div>
          </div>
          <span className="text-xs text-slate-400">
            {!m.canApprove ? '—' : m.approved ? `已同意 ${m.approvedAt ? formatDate(m.approvedAt) : ''}` : '等待中'}
          </span>
        </li>
      ))}
    </ul>
  )
}
