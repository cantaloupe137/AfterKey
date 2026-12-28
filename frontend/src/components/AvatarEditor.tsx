import { useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { avatarRequest, username } from '../services/api'
import { Avatar } from './AccountMenu'
import { useFeedback } from './Feedback'

export type ProfileContext = {
  image: string | null | undefined
  setImage: (value: string | null) => void
  setLabel: (value: string) => void
}

async function thumbnail(file: File) {
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)
    throw new Error('請選擇 5 MB 以內的 JPG、PNG 或 WebP。')
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('無法讀取圖片，請換一張試試。') })
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 160
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('瀏覽器無法產生預覽。')
    const {width, height} = bitmap
    const size = Math.min(width, height)
    ctx.drawImage(bitmap, (width-size)/2, (height-size)/2, size, size, 0, 0, 160, 160)
    const bytes = ctx.getImageData(0, 0, 160, 160).data
    let raw = ''
    for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i+8192))
    return { preview: canvas.toDataURL(), pixels: btoa(raw) }
  } finally { bitmap.close() }
}

export default function AvatarEditor({name}: {name: string}) {
  const { image, setImage } = useOutletContext<ProfileContext>()
  const { ask, notify } = useFeedback()
  const input = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState<Awaited<ReturnType<typeof thumbnail>>>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function select(file: File) {
    setBusy(true)
    setError('')
    setDraft(undefined)
    try { setDraft(await thumbnail(file)) }
    catch (e) { setError(e instanceof Error ? e.message : '無法產生預覽。') }
    finally { setBusy(false) }
  }

  async function submit(remove: boolean) {
    if (remove && !await ask({title:'移除頭像？',detail:'移除後會改用顯示名稱的第一個字。',action:'確定移除',tone:'danger'})) return
    if (!remove && !draft) return
    setBusy(true)
    setError('')
    try {
      const result = await avatarRequest(remove ? {remove:true} : {pixels:draft!.pixels})
      setImage(result.image)
      setDraft(undefined)
      notify(remove ? '已移除頭像。' : '已更新頭像。')
    } catch { setError('頭像更新失敗，請稍後重試。') }
    finally { setBusy(false) }
  }

  return <div className="space-y-3">
    <div className="flex items-center gap-4">
      <Avatar large image={draft?.preview || image} label={name.trim() || username()}/>
      <div className="min-w-0">
        <h2 className="text-lg font-semibold text-white">{draft ? '頭像預覽' : '個人資料'}</h2>
        <p className="break-all text-sm text-slate-300">@{username()}</p>
        <input type="file" ref={input} hidden aria-label="選擇頭像" accept="image/jpeg,image/png,image/webp"
          onChange={e => { const file=e.target.files?.[0]; e.target.value=''; if(file) void select(file) }}/>
        <div className="mt-2 flex flex-wrap gap-3 text-sm">
          <button type="button" disabled={busy || image === undefined} onClick={()=>input.current?.click()} className="text-cyan-200 hover:underline">{image || draft ? '更換頭像' : '上傳頭像'}</button>
          {image && !draft && <button type="button" disabled={busy} className="text-rose-200" onClick={()=>void submit(true)}>移除</button>}
        </div>
      </div>
    </div>
    <p className="text-xs leading-5 text-slate-400">僅自己可見。支援 JPG、PNG、WebP，最大 5 MB，圖片會置中裁切。</p>
    {draft && <div className="flex items-center gap-4 text-sm">
      <button type="button" disabled={busy} className="primary px-4 py-2" onClick={()=>void submit(false)}>儲存頭像</button>
      <button type="button" disabled={busy} onClick={()=>{setDraft(undefined); setError('')}}>取消</button>
    </div>}
    {busy && <p role="status" className="text-sm text-cyan-200">處理中…</p>}
    {(error || image==='') && <p role="alert" className="text-sm text-rose-200">{error || '無法載入頭像，請重新整理。'}</p>}
  </div>
}
