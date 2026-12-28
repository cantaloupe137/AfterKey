import { trashQuestion, useFeedback } from '../components/Feedback'
import { Icon, VaultArt } from '../components/Midnight'
import { useState } from 'react'
import Trash from '../components/Trash'
import { Link } from 'react-router-dom'
import { AllChecks } from '../components/Handoff'
import VaultCard from '../components/VaultCard'
import { confirmations } from '../lib/checkins'
import { me, lifecycle } from '../services/api'
import { useFeed } from '../components/NotificationFeed'
import type { Vault } from '../types'

function Stat({ label, value, tone, icon }: { icon: Vault['status'] | 'ALL'; label: string; value: number; tone: string }) {
  return (
    <div className="glass stat p-4">
      <span className={`stat-icon ${tone}`}><Icon type={icon} /></span>
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`mt-1 text-3xl font-semibold tabular-nums ${tone}`}>{value}</p>
    </div>
  )
}

export default function Dashboard() {
  const { ask, notify } = useFeedback()
  const { data, error, loading } = useFeed()
  const key = 'afterkey.hidden.' + me()
  const [trash, setTrash] = useState(false)
  const [showHidden, setShowHidden] = useState(false)
  const [warning, setWarning] = useState('')
  const [hidden, setHidden] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(key) ?? '[]')) }
    catch { return new Set() }
  })
  const [removing, setRemoving] = useState(false)
  async function remove(v: Vault) {
    if (!await ask(trashQuestion(v.title))) return
    setRemoving(true)
    setWarning('')
    try { await lifecycle(v.vaultId, 'trash'); notify('已移至回收桶，30 天內可還原。') }
    catch (err) { setWarning(err instanceof Error ? err.message : '無法移至回收桶') }
    finally { setRemoving(false) }
  }
  function toggle(id: string) {
    const next = new Set(hidden)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    try {
      localStorage.setItem(key, JSON.stringify([...next]))
      setHidden(next)
      notify(next.has(id) ? '已隱藏保管箱，交付設定不變。' : '已取消隱藏。', 'info')
      setWarning('')
    } catch {
      setWarning('無法儲存設定，請允許瀏覽器使用本機儲存空間。')
    }
  }
  const vaults: Vault[] = (data ?? []).filter(v => hidden.has(v.vaultId) === showHidden)
  const hiddenCount = (data ?? []).filter(v => hidden.has(v.vaultId)).length
  const count = (s: Vault['status']) => vaults.filter((v) => v.status === s).length
  const pending = vaults.filter(v => v.status === 'LOCKED' && confirmations(v).some(c => c.id === me() && !c.valid))

  return (
    <div className="space-y-5">
      <section className="glass overview">
        <div>
          <p className="eyebrow">DIGITALWILL &nbsp; / &nbsp; OVERVIEW</p>
          <h1>我的保管箱</h1>
          <p className="text-sm text-slate-300">每分鐘檢查解鎖條件，已解鎖的檔案可在<Link className="text-violet-200 underline underline-offset-4" to="/inbox">收件匣</Link>下載。</p>
        </div>
        <VaultArt />
      </section>
      {!trash && <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat icon="ALL" label={showHidden ? '已隱藏' : '顯示中'} value={vaults.length} tone="text-white" />
        <Stat icon="LOCKED" label="封存中" value={count('LOCKED')} tone="text-violet-300" />
        <Stat icon="UNLOCKED" label="已解鎖" value={count('UNLOCKED')} tone="text-emerald-300" />
        <Stat icon="DRAFT" label="草稿" value={count('DRAFT')} tone="text-slate-300" />
      </section>}

      {!trash && <AllChecks vaults={data??[]}/>}
      {!trash && pending.length > 0 && <Link to={'/vaults/' + pending[0].vaultId}
        className="glass flex flex-wrap justify-between gap-2 p-4 text-sm">
        <span className="text-amber-200">有 {pending.length} 個保管箱等你簽到</span>
        <span className="text-violet-200">前往簽到 →</span>
      </Link>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{trash ? '回收桶' : showHidden ? '已隱藏的保管箱' : '保管箱清單'}</h2>
        <div className="flex gap-2">
        <button type="button" aria-pressed={trash} onClick={() => setTrash(!trash)}
          className="rounded-lg border border-white/15 px-3 py-2 text-sm text-violet-200 hover:bg-white/10">
          {trash ? '返回清單' : '回收桶'}
        </button>
        {!trash && <button type="button" aria-pressed={showHidden} onClick={() => setShowHidden(!showHidden)}
          className="rounded-lg border border-white/15 px-3 py-2 text-sm text-violet-200 hover:bg-white/10">
          {showHidden ? '返回我的保管箱' : `已隱藏（${hiddenCount}）`}
        </button>}
        </div>
        {!trash && showHidden && <p className="w-full text-xs text-slate-400">隱藏只影響此瀏覽器的儀表板，收件匣、通知與解鎖條件照常運作。</p>}
        {warning && <p role="alert">{warning}</p>}
      </div>

      {trash ? <Trash /> : <>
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
          <article key={v.vaultId} className="glass vault-card flex flex-col">
            <VaultCard vault={v} />
            <div className="mx-5 mb-3 flex justify-end gap-4 border-t border-white/10 pt-3 text-sm">
              {v.ownerId === me() && <button type="button" className="mr-auto text-rose-200" disabled={removing}
                onClick={() => remove(v)} aria-label={`將 ${v.title} 移至回收桶`}>移至回收桶</button>}
              <button type="button" onClick={() => toggle(v.vaultId)}
                aria-label={`${showHidden ? '取消隱藏' : '隱藏'} ${v.title}`}
                className="text-violet-200 hover:text-white">
                {showHidden ? '取消隱藏' : '隱藏'}
              </button>
            </div>
          </article>
        ))}
      </section>
      </>}
    </div>
  )
}
