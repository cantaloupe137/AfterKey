import { useFeedback } from '../components/Feedback'
import FileDrop from '../components/FileDrop'
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {Settings} from '../components/Handoff'
import {hasInactivity} from '../lib/rules'
import type {Handoff} from '../types'
import RuleEditor from '../components/RuleEditor'
import { validateRule } from '../lib/rules'
import { createVault, uploadFiles, sealVault, listUsers, me } from '../services/api'
import { useApi } from '../services/useApi'
import type { RuleGroup } from '../types'

interface MemberDraft {
  selected: boolean
  canApprove: boolean
  isRecipient: boolean
}

const field =
  'w-full rounded-lg border border-white/10 bg-slate-900/70 px-3 py-2 text-sm text-white outline-none focus:border-violet-400'

function defaultRules(): RuleGroup {
  const d = new Date()
  d.setFullYear(d.getFullYear() + 1)
  d.setHours(0, 0, 0, 0)
  return {
    operator: 'AND',
    conditions: [
      { type: 'DATE', value: d.toISOString() },
      { type: 'APPROVAL', required: 2 },
    ],
  }
}

export default function CreateVault() {
  const { notify } = useFeedback()
  const navigate = useNavigate()
  const { data: users, error: userError, loading } = useApi(listUsers)


  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [privateNote, setPrivateNote] = useState('')
  const [members, setMembers] = useState<Record<string, MemberDraft>>({})
  const [handoff,setHandoff]=useState<Handoff>({})
  const [rules, setRules] = useState<RuleGroup>(defaultRules)
  const [errors, setErrors] = useState<string[]>([])
  const [files, setFiles] = useState<File[]>([])
  const [progress, setProgress] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const draftOf = (id: string): MemberDraft =>
    members[id] ?? { selected: id === me(), canApprove: id === me(), isRecipient: false }

  const patch = (id: string, p: Partial<MemberDraft>) => setMembers((m) => ({ ...m, [id]: { ...draftOf(id), ...p } }))

  const approverCount = useMemo(
    () => (users ?? []).filter((u) => draftOf(u.userId).selected && draftOf(u.userId).canApprove).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [users, members],
  )

  async function submit(e: FormEvent, seal: boolean) {
    e.preventDefault()
    const errs: string[] = []
    if (!title.trim()) errs.push('請輸入保管箱名稱')
    if (seal) {
      errs.push(...validateRule(rules, approverCount))
      if (!(users ?? []).some((u) => draftOf(u.userId).selected && draftOf(u.userId).isRecipient)) errs.push('請至少指定一位接收者')
    }
    setErrors(errs)
    if (errs.length) return

    if (files.some(f => !f.size || f.size > 25*1024*1024 || f.name.length>150)) {
      setErrors(['檔案須非空、每個不超過 25 MiB，檔名最多 150 字。'])
      return
    }
    setSubmitting(true)
    try {
      const v = await createVault({
        title,
        description,
        privateNote, handoff,
        rules,
        files: [],
        seal: seal && !files.length,
        members: (users ?? [])
          .filter((u) => draftOf(u.userId).selected)
          .map((u) => ({ userId: u.userId, canApprove: draftOf(u.userId).canApprove, isRecipient: draftOf(u.userId).isRecipient })),
      })
      if (files.length) {
        try {
          const failed = await uploadFiles(v.vaultId, files, setProgress)
          if (failed.length) throw new Error('上傳失敗：'+failed.map(f=>f.name).join('、'))
          if (seal) await sealVault(v.vaultId)
        } catch (err) {
          navigate('/vaults/'+v.vaultId, {state:{notice:'已存為草稿，請確認已上傳檔案，再補上缺少的檔案並封存。'+String(err)}})
          return
        }
      }
      notify(seal ? '保管箱已建立並封存。' : '已儲存為草稿。')
      navigate(`/vaults/${v.vaultId}`)
    } catch (err) {
      setErrors([err instanceof Error ? err.message : '建立失敗'])
      setSubmitting(false)
    }
  }

  return (
    <form className="mx-auto max-w-3xl space-y-6" onSubmit={(e) => submit(e, true)}>
      <header>
        <p className="eyebrow">DIGITALWILL &nbsp; / &nbsp; NEW VAULT</p>
        <h1 className="text-2xl font-semibold text-white">建立保管箱</h1>
        <p className="mt-1 text-sm text-slate-400">封存後，只有在解鎖條件成立時才能打開。</p>
      </header>

      <section className="glass space-y-4 p-5">
        <h2 className="font-medium text-white">1. 基本資料</h2>
        <label className="block space-y-1">
          <span className="text-sm text-slate-300">保管箱名稱</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={field} placeholder="例如：時光膠囊" />
        </label>
        <label className="block space-y-1">
          <span className="text-sm text-slate-300">描述（全體成員可見）</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className={field} placeholder="例如：畢業後一起打開的影片" />
        </label>
        <label className="block space-y-1">
          <span className="text-sm text-violet-200">私人留言（選填）</span>
          <textarea value={privateNote} onChange={e=>setPrivateNote(e.target.value)} maxLength={2000}
            rows={4} className={field} placeholder="寫給未來收到這份資料的人…"/>
          <span className="block text-xs text-slate-400">你可以預覽，解鎖後才開放給指定接收者。{privateNote.length} / 2000</span>
        </label>
      </section>

      <section className="glass space-y-3 p-5">
        <h2 className="font-medium text-white">2. 檔案</h2>
        <FileDrop files={files} onChange={setFiles} disabled={submitting} progress={progress} />
        <p className="text-sm text-slate-400">請使用測試資料，勿上傳私人文件。</p>
      </section>

      <section className="glass space-y-3 p-5">
        <h2 className="font-medium text-white">3. 成員與權限</h2>{userError && <p role="alert">{userError}</p>}
        <p className="text-sm text-cyan-200">找不到接收者？先儲存草稿，再從草稿頁用電子郵件邀請。等對方接受後再封存。</p>
        <ul className="divide-y divide-white/5">
          {(users ?? []).map((u) => {
            const d = draftOf(u.userId)
            const isOwner = u.userId === me()
            return (
              <li key={u.userId} className="flex flex-wrap items-center gap-x-5 gap-y-2 py-3">
                <label className="flex min-w-40 items-center gap-2 text-sm text-slate-100">
                  <input type="checkbox" checked={d.selected} disabled={isOwner} onChange={(e) => patch(u.userId, { selected: e.target.checked })} />
                  <span className="break-all">{u.name}</span>
                  {isOwner && <span className="text-xs text-violet-300">（我）</span>}
                </label>
                <label className="flex items-center gap-1.5 text-sm text-slate-300">
                  <input type="checkbox" disabled={!d.selected} checked={d.selected && d.canApprove} onChange={(e) => patch(u.userId, { canApprove: e.target.checked })} />
                  有同意權
                </label>
                <label className="flex items-center gap-1.5 text-sm text-slate-300">
                  <input type="checkbox" disabled={!d.selected} checked={d.selected && d.isRecipient} onChange={(e) => patch(u.userId, { isRecipient: e.target.checked })} />
                  接收者
                </label>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="glass space-y-3 p-5">
        <h2 className="font-medium text-white">4. 解鎖條件</h2>
        <p className="text-sm leading-6 text-cyan-200">封存後，除建立者外，每位接收者及同意者都須在最近 30 天內簽到。即使選「任一符合」也必須全員簽到。簽到與投票分開計算。</p>
        <RuleEditor demo={handoff.demo} value={rules} onChange={setRules} approverCount={approverCount} />
      </section>

      <section className="glass p-5">
        <Settings value={handoff} change={setHandoff} inactivity={hasInactivity(rules)}
          members={(users??[]).filter(u=>u.userId!==me()&&draftOf(u.userId).selected).map(u=>({...u,...draftOf(u.userId)}))}/>
      </section>
      {errors.length > 0 && (
        <ul className="space-y-1 rounded-xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm text-rose-200" role="alert">
          {errors.map((er) => (
            <li key={er}>• {er}</li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" disabled={submitting || loading || !users} onClick={(e) => submit(e, false)} className="rounded-lg border border-white/15 px-4 py-2 text-sm text-slate-200 hover:bg-white/5 disabled:opacity-50">
          儲存草稿
        </button>
        <button type="submit" disabled={submitting || loading || !users} className="primary px-5 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50">
          {submitting ? '封存中…' : '封存保管箱'}
        </button>
      </div>
    </form>
  )
}
