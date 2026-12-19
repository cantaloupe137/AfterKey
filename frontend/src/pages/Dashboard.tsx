import { Link } from 'react-router-dom'
import VaultCard from '../components/VaultCard'
import { listVaults } from '../services/api'
import { useApi } from '../services/useApi'
import type { Vault } from '../types'

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="glass p-4">
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`mt-1 text-3xl font-semibold tabular-nums ${tone}`}>{value}</p>
    </div>
  )
}

export default function Dashboard() {
  const { data, error, loading } = useApi(listVaults)
  const vaults: Vault[] = data ?? []
  const count = (s: Vault['status']) => vaults.filter((v) => v.status === s).length

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-2xl font-semibold text-white">我的保管箱</h1>
        <p className="mt-1 text-sm text-slate-400">系統每分鐘檢查一次解鎖條件，解鎖後請至收件匣查看。</p>
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="全部" value={vaults.length} tone="text-white" />
        <Stat label="封存中" value={count('LOCKED')} tone="text-violet-300" />
        <Stat label="已解鎖" value={count('UNLOCKED')} tone="text-emerald-300" />
        <Stat label="草稿" value={count('DRAFT')} tone="text-slate-300" />
      </section>

      {error && <p className="rounded-lg bg-rose-500/10 p-3 text-sm text-rose-200">載入失敗：{error}</p>}
      {loading && !data && <p className="text-sm text-slate-400">載入中…</p>}

      {data && vaults.length === 0 && (
        <div className="glass p-10 text-center">
          <p className="mb-4 text-slate-300">還沒有任何保管箱</p>
          <Link to="/vaults/new" className="rounded-lg bg-violet-500 px-4 py-2 text-sm text-white">
            建立第一個保管箱
          </Link>
        </div>
      )}

      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {vaults.map((v) => (
          <VaultCard key={v.vaultId} vault={v} />
        ))}
      </section>
    </div>
  )
}
