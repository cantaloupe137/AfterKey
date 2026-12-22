import { useState } from 'react'
import { Link } from 'react-router-dom'
import VaultCard from '../components/VaultCard'
import { listVaults, me } from '../services/api'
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
  const key = 'afterkey.hidden.' + me()
  const [showHidden, setShowHidden] = useState(false)
  const [warning, setWarning] = useState('')
  const [hidden, setHidden] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(key) ?? '[]')) }
    catch { return new Set() }
  })
  function toggle(id: string) {
    const next = new Set(hidden)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    try {
      localStorage.setItem(key, JSON.stringify([...next]))
      setHidden(next)
      setWarning('')
    } catch {
      setWarning('無法儲存設定，請允許瀏覽器使用本機儲存空間。')
    }
  }
  const vaults: Vault[] = (data ?? []).filter(v => hidden.has(v.vaultId) === showHidden)
  const hiddenCount = (data ?? []).filter(v => hidden.has(v.vaultId)).length
  const count = (s: Vault['status']) => vaults.filter((v) => v.status === s).length

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-2xl font-semibold text-white">我的保管箱</h1>
        <p className="mt-1 text-sm text-slate-400">系統每分鐘檢查一次解鎖條件，解鎖後請至收件匣查看。</p>
      </section>

      <div>
        <button type="button" aria-pressed={showHidden} onClick={() => setShowHidden(!showHidden)}
          className="rounded-lg border border-white/15 px-3 py-2 text-sm text-violet-200 hover:bg-white/10">
          {showHidden ? '返回我的保管箱' : `已隱藏（${hiddenCount}）`}
        </button>
        <p className="mt-2 text-xs text-slate-400">隱藏只影響此瀏覽器中你的儀表板，收件匣、通知與解鎖條件照常運作。</p>
        {warning && <p role="alert">{warning}</p>}
      </div>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={showHidden ? '已隱藏' : '顯示中'} value={vaults.length} tone="text-white" />
        <Stat label="封存中" value={count('LOCKED')} tone="text-violet-300" />
        <Stat label="已解鎖" value={count('UNLOCKED')} tone="text-emerald-300" />
        <Stat label="草稿" value={count('DRAFT')} tone="text-slate-300" />
      </section>

      {error && <p className="rounded-lg bg-rose-500/10 p-3 text-sm text-rose-200">載入失敗：{error}</p>}
      {loading && !data && <p className="text-sm text-slate-400">載入中…</p>}

      {data && !showHidden && data.length === 0 && (
        <div className="glass p-10 text-center">
          <p className="mb-4 text-slate-300">還沒有任何保管箱</p>
          <Link to="/vaults/new" className="rounded-lg bg-violet-500 px-4 py-2 text-sm text-white">
            建立第一個保管箱
          </Link>
        </div>
      )}

      {data && vaults.length === 0 && (showHidden || data.length > 0) && (
        <p className="text-slate-400">{showHidden ? '目前沒有隱藏的保管箱' : '所有保管箱都已隱藏，可到「已隱藏」還原。'}</p>
      )}
      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {vaults.map((v) => (
          <article key={v.vaultId} className="glass flex flex-col">
            <VaultCard vault={v} />
            <button type="button" onClick={() => toggle(v.vaultId)}
              aria-label={`${showHidden ? '還原' : '隱藏'} ${v.title}`}
              className="mx-5 mb-3 border-t border-white/10 pt-3 text-right text-sm text-violet-200 hover:text-white">
              {showHidden ? '還原' : '隱藏'}
            </button>
          </article>
        ))}
      </section>
    </div>
  )
}
