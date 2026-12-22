import { Icon } from '../components/Midnight'
import FileInfo from '../components/FileInfo'
import { useLocation } from 'react-router-dom'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import DownloadButton from '../components/DownloadButton'
import ApprovalProgress from '../components/ApprovalProgress'
import Countdown from '../components/Countdown'
import EventTimeline from '../components/EventTimeline'
import MemberList from '../components/MemberList'
import RuleChecklist from '../components/RuleChecklist'
import StatusBadge from '../components/StatusBadge'
import { collectLeaves, evaluateRule, formatDate, hasInactivity, isGroup, requiredApprovals, targetDate } from '../lib/rules'
import { uploadFile, approveVault, cancelVault, checkIn, getVault, me, now, sealVault } from '../services/api'
import { useApi } from '../services/useApi'
import { editDraft } from '../services/api'
import RuleEditor from '../components/RuleEditor'
import type { RuleGroup, Vault } from '../types'

function waitingForUnlock(vault: Vault) {
  return vault.status === 'LOCKED' && vault.members.some(m => m.isRecipient) && evaluateRule(vault.rules, {
    now: now(),
    approvedCount: vault.members.filter(m => m.canApprove && m.approved).length,
    lastCheckInAt: new Date(vault.lastCheckInAt ?? vault.createdAt).getTime(),
  })
}

export default function VaultDetail() {
  const { id = '' } = useParams()
  const { data: vault, error, loading } = useApi(() => getVault(id), [id], waitingForUnlock)
  const [busy, setBusy] = useState(false)
  const [draft,setDraft] = useState<RuleGroup|null>(null)
  const [actionError, setActionError] = useState<string | null>(useLocation().state?.notice ?? null)

  async function act(fn: () => Promise<unknown>) {
    setBusy(true)
    setActionError(null)
    try {
      await fn()
    } catch (e) {
      setActionError(e instanceof Error ? e.message : '操作失敗')
    } finally {
      setBusy(false)
    }
  }

  if (loading && !vault) return <p className="text-sm text-slate-400">載入中…</p>
  if (error || !vault) {
    return (
      <div className="glass p-8 text-center">
        <p className="mb-3 text-slate-300">{error ?? '找不到保管箱'}</p>
        <Link to="/" className="text-sm text-violet-300">
          回儀表板
        </Link>
      </div>
    )
  }

  const approvedCount = vault.members.filter((m) => m.approved).length
  const required = requiredApprovals(vault.rules)
  const target = targetDate(vault.rules)
  const context = {
    now: now(),
    approvedCount,
    lastCheckInAt: new Date(vault.lastCheckInAt ?? vault.createdAt).getTime(),
  }
  const leaves = collectLeaves(vault.rules, context)
  const pending = waitingForUnlock(vault)
  const mine = vault.members.find((m) => m.userId === me())
  const isOwner = vault.ownerId === me()
  const canApprove = vault.status === 'LOCKED' && !!mine?.canApprove && !mine.approved
  const canDownload = vault.status === 'UNLOCKED' && (isOwner || !!mine?.isRecipient)
  const operator = isGroup(vault.rules) ? vault.rules.operator : null
  const unlocked = vault.status === 'UNLOCKED'

  return (
    <div className="space-y-6">
      <Link to="/" className="text-sm text-slate-400 hover:text-white">
        ← 回儀表板
      </Link>

      <section className={`glass p-6 ${unlocked ? 'unlock-glow border-emerald-400/30' : ''}`}>
        {isOwner && vault.status==='DRAFT' && isGroup(vault.rules) && !vault.rules.conditions.some(isGroup) &&
          (draft ? <form className="mb-6 space-y-3" onSubmit={e=>{
            e.preventDefault()
            const fields=new FormData(e.currentTarget)
            void act(async()=>{
              await editDraft(id,String(fields.get('title')),String(fields.get('description')),draft)
              setDraft(null)
            })
          }}>
            <input aria-label="名稱" className="w-full rounded-lg bg-slate-900 p-3" required name="title" defaultValue={vault.title}/>
            <textarea aria-label="描述" className="w-full rounded-lg bg-slate-900 p-3" name="description" defaultValue={vault.description}/>
            <RuleEditor value={draft} onChange={setDraft} approverCount={vault.members.filter(m=>m.canApprove).length}/>
            <button disabled={busy} className="rounded-lg bg-violet-600 px-4 py-2">儲存修改</button>
            <button type="button" className="ml-3" onClick={()=>setDraft(null)}>放棄修改</button>
          </form> : <button className="mb-3 text-cyan-200" onClick={()=>setDraft(vault.rules as RuleGroup)}>編輯草稿</button>)}
        <div className="flex flex-wrap items-start gap-5">
          <div className={`detail-symbol ${unlocked ? 'unlock-pop' : 'lock-float'}`} aria-hidden>
            <Icon type={vault.status} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold text-white">{vault.title}</h1>
              <StatusBadge status={vault.status} />
            </div>
            <p className="mt-1 text-sm text-slate-400">{vault.description || '（沒有描述）'}</p>
            <p className="mt-2 text-xs text-slate-500">
              建立於 {formatDate(vault.createdAt)}
              {vault.unlockedAt && <>・解鎖於 {formatDate(vault.unlockedAt)}</>}
            </p>
          </div>
        </div>
        {unlocked && <p className="unlock-pop mt-4 text-emerald-300">條件已成立，保管箱已解鎖。</p>}
        {pending && <p role="status" className="waiting">條件已達成，正在等待雲端解鎖。完成後會自動更新。</p>}
        {!pending && vault.status === 'LOCKED' && target !== null && (
          <div className="mt-5">
            <Countdown target={target} />
          </div>
        )}
      </section>

      {actionError && (
        <p className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-200" role="alert">
          {actionError}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="glass space-y-5 p-5">
          <h2 className="font-medium text-white">解鎖條件</h2>
          <RuleChecklist leaves={leaves} operator={operator} />
          {required !== null && <ApprovalProgress approved={approvedCount} required={required} />}

          <div className="flex flex-wrap gap-3">
            {canApprove && (
              <button disabled={busy} onClick={() => act(() => approveVault(id))} className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-400 disabled:opacity-50">
                同意解鎖
              </button>
            )}
            {vault.status === 'DRAFT' && isOwner && !draft && (
              <button disabled={busy} onClick={() => act(() => sealVault(id))} className="rounded-lg bg-violet-500 px-5 py-2 text-sm font-medium text-white hover:bg-violet-400 disabled:opacity-50">
                封存保管箱
              </button>
            )}
            {vault.status === 'LOCKED' && isOwner && hasInactivity(vault.rules) && (
              <button disabled={busy} onClick={() => act(() => checkIn(id))} className="rounded-lg border border-cyan-400/40 px-5 py-2 text-sm text-cyan-200 hover:bg-cyan-500/10 disabled:opacity-50">
                我還在（定期確認）
              </button>
            )}
            {isOwner && (vault.status === 'LOCKED' || vault.status === 'DRAFT') && (
              <button
                disabled={busy}
                onClick={() => confirm('取消後無法復原，確定要取消這個保管箱嗎？') && act(() => cancelVault(id))}
                className="rounded-lg border border-rose-400/30 px-4 py-2 text-sm text-rose-200 hover:bg-rose-500/10 disabled:opacity-50"
              >
                取消保管箱
              </button>
            )}
          </div>
        </section>

        <section className="glass p-5">
          <h2 className="mb-2 font-medium text-white">成員授權狀態</h2>
          <MemberList members={vault.members} ownerId={vault.ownerId} />
        </section>
      </div>

      <section className="glass p-5">
        <h2 className="mb-3 font-medium text-white">檔案</h2>
        {isOwner && vault.status==='DRAFT' && <label className="mb-3 block text-sm text-cyan-200">新增附件（上限 25 MiB）
          <input className="block max-w-full py-2" type="file" disabled={busy} onChange={e=>{
            const file=e.target.files?.[0]
            e.target.value=''
            if(file) void act(()=>uploadFile(id,file))
          }}/>
        </label>}
        {vault.files.length === 0 && <p className="text-sm text-slate-500">沒有檔案</p>}
        <ul className="space-y-2">
          {vault.files.map((f) => (
            <li key={f.fileId} className="flex items-center justify-between gap-3 rounded-lg bg-white/5 px-3 py-2.5">
              <FileInfo name={f.fileName} size={f.fileSize} />
              {canDownload ? <DownloadButton id={id} file={f} /> : (
                <span className="max-w-[40%] text-right text-xs text-slate-400">{vault.status === 'UNLOCKED' ? '僅建立者與指定接收者可下載' : pending ? '等待解鎖中…' : '尚未解鎖'}</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="glass p-5">
        <h2 className="mb-3 font-medium text-white">活動紀錄</h2>
        <EventTimeline events={vault.events} />
      </section>
    </div>
  )
}
