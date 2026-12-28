import { Link } from 'react-router-dom'
import type { Vault } from '../types'
import { collectLeaves, describeRule, isGroup, requiredApprovals, targetDate } from '../lib/rules'
import { me, now } from '../services/api'
import { confirmations } from '../lib/checkins'
import StatusBadge from './StatusBadge'
import ApprovalProgress from './ApprovalProgress'

export default function VaultCard({ vault }: { vault: Vault }) {
  const approved = vault.members.filter((m) => m.approved).length
  const checks = confirmations(vault)
  const required = requiredApprovals(vault.rules)
  const target = targetDate(vault.rules)
  const leaves = collectLeaves(vault.rules, {
    now: now(), demo:vault.handoff?.demo,
    approvedCount: approved,
    lastCheckInAt: new Date(vault.lastCheckInAt ?? vault.createdAt).getTime(),
  })
  const metCount = leaves.filter((l) => l.met).length
  const days = target ? Math.ceil((target - now()) / 86_400_000) : null
  const op = isGroup(vault.rules) ? vault.rules.operator : null

  return (
    <Link
      to={`/vaults/${vault.vaultId}`}
      className="group block flex-1 rounded-xl p-5 transition hover:border-violet-400/40 hover:bg-slate-900/70"
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <h3 className="text-lg font-semibold text-white group-hover:text-violet-200">{vault.title}</h3>
        <StatusBadge status={vault.status} />
      </div>
      <p className="mb-4 line-clamp-2 min-h-10 text-sm text-slate-400">{vault.description || '（沒有描述）'}</p>

      <p className="mb-3 text-xs text-slate-400">
        {vault.handoff?.demo && <strong className="text-amber-200">展示模式 · </strong>}解鎖條件：{describeRule(vault.rules,vault.handoff?.demo)}
        {op && leaves.length > 1 && <span className="ml-1 text-slate-500">（{op === 'AND' ? '全部成立' : '任一成立'}）</span>}
      </p>

      {vault.status === 'LOCKED' && (
        <div className="space-y-3">
          {required !== null && <ApprovalProgress approved={approved} required={required} />}
          {!!checks.length && <div className="flex justify-between text-xs text-cyan-200">
            成員簽到 {checks.filter(c => c.valid).length} / {checks.length}
            {checks.some(c => c.id === me() && !c.valid) && <span className="text-amber-200">待我簽到</span>}
          </div>}
          <div className="flex justify-between text-xs text-slate-400">
            <span>
              條件 {metCount} / {leaves.length}
            </span>
            {days !== null && <span>{days > 0 ? `還有 ${days} 天` : '日期已到'}</span>}
          </div>
        </div>
      )}
      {vault.status === 'UNLOCKED' && <p className="text-xs text-emerald-300">已解鎖，共 {vault.files.length} 個檔案</p>}
      {vault.status === 'DRAFT' && <p className="text-xs text-slate-500">尚未封存</p>}
    </Link>
  )
}
