import { useFeedback } from './Feedback'
import { useEffect, useState } from 'react'
import { downloadFile, sha256 } from '../services/api'
import type { VaultFile } from '../types'

export default function DownloadButton({ id, file }: { id: string; file: VaultFile }) {
  const { notify } = useFeedback()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [link, setLink] = useState('')

  useEffect(() => {
    if (!link) return
    // The signed URL expires after 90 seconds.
    const timer = window.setTimeout(() => setLink(''), 75000)
    return () => clearTimeout(timer)
  }, [link])

  async function download() {
    setBusy(true)
    setMessage('')
    setLink('')
    try {
      const { downloadUrl, fileName } = await downloadFile(id, file.fileId)
      if (!downloadUrl || new URL(downloadUrl).protocol !== 'https:') throw new Error('下載連結無效，請重試。')
      if (!file.sha256) setLink(downloadUrl)
      const response = await fetch(downloadUrl, { credentials: 'omit', signal: AbortSignal.timeout(60000) })
      if (!response.ok) {
        setLink('')
        throw new Error(response.status === 404 ? '找不到檔案，請聯絡建立者。' : `下載失敗（${response.status}），請重試。`)
      }
      const blob = await response.blob()
      if (blob.size !== file.fileSize) {
        setLink('')
        throw new Error('檔案大小不符，請重新下載。')
      }
      if (file.sha256) {
        if (await sha256(blob)!==file.sha256) throw new Error('SHA-256 驗證失敗，已停止下載。')
        setMessage('SHA-256 驗證通過')
      } else setMessage('舊檔無摘要，僅核對大小')
      const anchor = document.createElement('a')
      anchor.href = URL.createObjectURL(blob)
      anchor.download = fileName
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(anchor.href), 60000)
      notify('已送出下載，請查看瀏覽器的下載清單。','info')
    } catch (err) {
      setMessage(err instanceof Error && err.name === 'Error' ? err.message : '下載未完成，請檢查連線後重試。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="text-right text-xs text-slate-300">
      <button type="button" disabled={busy} onClick={download} aria-label={`下載 ${file.fileName}`}
        className="whitespace-nowrap rounded-lg border border-white/20 px-3 py-1.5 text-white hover:bg-white/10 disabled:opacity-60">
        {busy ? '下載中…' : '下載'}
      </button>
      <p role="status" className="max-w-60">{message || (file.sha256?'下載時驗證 SHA-256':'舊檔無摘要')}</p>
      {link && <a href={link} target="_blank" rel="noreferrer" className="inline-block mt-1 text-emerald-300 underline">沒反應？直接下載</a>}
    </div>
  )
}
