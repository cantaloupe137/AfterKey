import { trashQuestion, useFeedback } from '../components/Feedback'
import { Icon } from '../components/Midnight'
import FileInfo from '../components/FileInfo'
import FileDrop from '../components/FileDrop'
import { InvitePanel } from '../components/Invitations'
import { useLocation, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import DownloadButton from '../components/DownloadButton'
import ApprovalProgress from '../components/ApprovalProgress'
import Countdown from '../components/Countdown'
import EventTimeline from '../components/EventTimeline'
import { confirmations } from '../lib/checkins'
import MemberList from '../components/MemberList'
import RuleChecklist from '../components/RuleChecklist'
import StatusBadge from '../components/StatusBadge'
import { collectLeaves, evaluateRule, formatDate, hasInactivity, isGroup, requiredApprovals, targetDate } from '../lib/rules'
import { lifecycle, uploadFiles, approveVault, cancelVault, checkIn, getVault, me, now, sealVault } from '../services/api'
import { useApi } from '../services/useApi'
import { editDraft } from '../services/api'
import {Settings,Summary,Receipts} from '../components/Handoff'
import type {Handoff} from '../types'
import RuleEditor from '../components/RuleEditor'
import type { RuleGroup, Vault } from '../types'

function waitingForUnlock(vault: Vault) {
  return vault.status === 'LOCKED' && confirmations(vault).every(c=>c.valid) && vault.members.some(m => m.isRecipient) && evaluateRule(vault.rules, {
    now: now(), demo:vault.handoff?.demo,
    approvedCount: vault.members.filter(m => m.canApprove && m.approved).length,
    lastCheckInAt: new Date(vault.lastCheckInAt ?? vault.createdAt).getTime(),
  })
}

export default function VaultDetail() {
  const { ask, notify } = useFeedback()
  const navigate = useNavigate()
  const [files,setFiles] = useState<File[]>([])
  const [progress,setProgress] = useState('')
  const { id = '' } = useParams()
  const { data: vault, error, loading } = useApi(() => getVault(id), [id], v => (v.status==="LOCKED" && !!v.handoff?.demo) || !!v.invitations?.length || waitingForUnlock(v))
  const [busy, setBusy] = useState(false)
  const [handoff,setHandoff]=useState<Handoff>({})
  const [draft,setDraft] = useState<RuleGroup|null>(null)
  const [actionError, setActionError] = useState<string | null>(useLocation().state?.notice ?? null)

  async function act(fn: () => Promise<unknown>, success?: string) {
    setBusy(true)
    setActionError(null)
    try {
      await fn()
      if (success) notify(success)
    } catch (e) {
      notify(e instanceof Error ? e.message : '操作失敗', 'danger')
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
    now: now(), demo:vault.handoff?.demo,
    approvedCount,
    lastCheckInAt: new Date(vault.lastCheckInAt ?? vault.createdAt).getTime(),
  }
  const leaves = collectLeaves(vault.rules, context)
  const pending = waitingForUnlock(vault)
  const mine = vault.members.find((m) => m.userId === me())
  const isOwner = vault.ownerId === me()
  const checks = confirmations(vault)
  const myCheck = checks.find(c=>c.id===me())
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
              await editDraft(id,String(fields.get('title')),String(fields.get('description')),draft,String(fields.get('privateNote') ?? ''),handoff)
              setDraft(null)
              notify('已儲存草稿修改。')
            })
          }}>
            <input aria-label="名稱" className="w-full rounded-lg bg-slate-900 p-3" required name="title" defaultValue={vault.title}/>
            <textarea aria-label="描述" className="w-full rounded-lg bg-slate-900 p-3" name="description" defaultValue={vault.description}/>
            <label className="block text-sm text-violet-200">私人留言（解鎖後接收者可讀）
              <textarea name="privateNote" maxLength={2000} rows={4} className="mt-2 w-full rounded-lg bg-slate-900 p-3 text-white" defaultValue={vault.privateNote ?? ''}/>
            </label>
            <Settings value={handoff} change={setHandoff} legacy={!vault.checkInMembers} members={vault.members.filter(m=>m.userId!==me())} inactivity={hasInactivity(draft)}/>
            <RuleEditor demo={handoff.demo} value={draft} onChange={setDraft} approverCount={vault.members.filter(m=>m.canApprove).length}/>
            <button disabled={busy} className="rounded-lg bg-violet-600 px-4 py-2">儲存修改</button>
            <button type="button" className="ml-3" onClick={()=>setDraft(null)}>放棄修改</button>
          </form> : <button className="mb-3 text-cyan-200" onClick={()=>{setHandoff(vault.handoff??{});setDraft(vault.rules as RuleGroup)}}>編輯草稿</button>)}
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
        {!draft && <Summary v={vault}/>}
        <Receipts v={vault}/>
        {isOwner && <div className="mt-5 flex flex-wrap gap-3 border-t border-white/10 pt-4 text-sm">
          {(vault.status === 'LOCKED' || unlocked) && <button type="button" disabled={busy}
            className="primary px-4 py-2" onClick={async () => {
              if (await ask({title:'將「'+vault.title+'」退回草稿？', action:'退回草稿', tone:'warning',
                detail:'原有同意將清除，重新封存後需再次同意。已下載的副本無法收回，舊連結最多再有效 90 秒。'}))
                void act(async () => {
                  await lifecycle(id,'reopen')
                  setHandoff(vault.handoff??{})
                  notify('已退回草稿，可以修改內容及補件。')
                  if (isGroup(vault.rules) && !vault.rules.conditions.some(isGroup)) setDraft(vault.rules)
                })
            }}>重新編輯與補件</button>}
          <button type="button" disabled={busy} className="rounded-lg border border-rose-400/40 px-4 py-2 text-rose-200"
            onClick={async () => {
              if (await ask(trashQuestion(vault.title)))
                void act(async () => { await lifecycle(id,'trash'); navigate('/',{replace:true}) }, '已移至回收桶，30 天內可還原。')
            }}>移至回收桶</button>
        </div>}
        {unlocked && <p className="unlock-pop mt-4 text-emerald-300">條件已成立，保管箱已解鎖。</p>}
        {pending && <p role="status" className="waiting">條件已達成，正在等待雲端解鎖。完成後會自動更新。</p>}
        {!pending && vault.status === 'LOCKED' && target !== null && (
          <div className="mt-5">
            <Countdown target={target} />
          </div>
        )}
      </section>

      {isOwner && vault.status==='DRAFT' && vault.checkInMembers && <InvitePanel key={id} vault={vault}/>}
      {!!vault.privateNote && !draft && (isOwner || (unlocked && mine?.isRecipient)) && <section className="glass space-y-3 p-5">
        <h2 className="font-semibold text-violet-200">{isOwner ? '私人留言預覽' : '建立者給你的私人留言'}</h2>
        <p className="whitespace-pre-wrap break-words leading-7 text-slate-100">{vault.privateNote}</p>
        {isOwner && <p className="text-xs text-slate-400">只有你和解鎖後的指定接收者可以閱讀。</p>}
      </section>}
      {vault.status==='LOCKED' && checks.length>0 && <section className="glass space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold text-white">成員簽到　{checks.filter(c=>c.valid).length} / {checks.length}</h2>
          {myCheck && <button className="primary px-4 py-2 text-sm" disabled={busy}
            onClick={()=>act(()=>checkIn(id,vault.revision),'已簽到，有效期 30 天。')}>{myCheck.valid?'更新我的簽到':'我已確認，可聯絡我'}</button>}
        </div>
        <p className="text-sm text-slate-300">每位接收者與同意者（不含建立者）都要在最近 30 天內簽到，才可解鎖。簽到不代表同意，也不會重設建立者的失聯計時。</p>
        <ul className="divide-y divide-white/10">{checks.map(c=><li key={c.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
          <span className="break-all">{c.member?.name ?? '未找到成員'}{c.id===me()?'（我）':''}</span>
          <span className={c.valid?'text-emerald-300':'text-amber-200'}>{c.valid?'有效至 '+formatDate(c.until):c.member?.confirmedAt?'簽到已逾期':'尚未簽到'}</span>
        </li>)}</ul>
      </section>}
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
              <button disabled={busy} onClick={() => act(() => approveVault(id, vault.revision), '已記錄你的同意。')} className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-400 disabled:opacity-50">
                同意解鎖
              </button>
            )}
            {vault.status === 'DRAFT' && isOwner && !draft && !files.length && (
              <button disabled={busy} onClick={() => act(() => sealVault(id), '保管箱已封存。')} className="rounded-lg bg-violet-500 px-5 py-2 text-sm font-medium text-white hover:bg-violet-400 disabled:opacity-50">
                封存保管箱
              </button>
            )}
            {vault.status === 'LOCKED' && isOwner && hasInactivity(vault.rules) && (
              <button disabled={busy} onClick={() => act(() => checkIn(id), '已完成本次簽到。')} className="rounded-lg border border-cyan-400/40 px-5 py-2 text-sm text-cyan-200 hover:bg-cyan-500/10 disabled:opacity-50">
                我還在（定期確認）
              </button>
            )}
            {isOwner && (vault.status === 'LOCKED' || vault.status === 'DRAFT') && (
              <button
                disabled={busy}
                onClick={async () => {
                  if (await ask({title:'取消「'+vault.title+'」？', detail:'取消後將停止解鎖，無法恢復原狀態。', action:'確認取消保管箱', tone:'danger'}))
                    await act(() => cancelVault(id), '已取消保管箱。')
                }}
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
        {isOwner && vault.status==='DRAFT' && <div className="mb-4">
          <FileDrop files={files} onChange={next => { setFiles(next); setProgress('') }} disabled={busy} progress={progress} />
          {!!files.length && <button type="button" disabled={busy} className="primary px-4 py-2 text-sm"
            onClick={() => act(async () => {
              const failed = await uploadFiles(id,files,setProgress)
              setFiles(failed)
              notify(failed.length ? '部分檔案未上傳，請檢查清單。' : '檔案已全部上傳。', failed.length ? 'warning' : 'success')
              setProgress(failed.length ? '有 '+failed.length+' 個檔案上傳失敗，請確認下方清單後重試。' : '已上傳 '+files.length+' 個檔案，可以繼續補件或封存。')
            })}>{busy ? '處理中…' : '上傳選取的檔案（'+files.length+'）'}</button>}
        </div>}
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
        <h2 className="mb-3 font-medium text-white">保管箱時間軸</h2>
        <EventTimeline events={vault.events} members={vault.members} />
      </section>
    </div>
  )
}
