import { Icon } from '../components/Midnight'
import { Receipts } from '../components/Handoff'
import FileInfo from '../components/FileInfo'
import DownloadButton from '../components/DownloadButton'
import { Link } from 'react-router-dom'
import { formatBytes, formatDate } from '../lib/rules'
import { me } from '../services/api'
import { useFeed } from '../components/NotificationFeed'

export default function Inbox() {
  const { data, loading, error, messages, mark, inbox, saving } = useFeed()
  const received = (data ?? []).filter(
    (v) => v.status === 'UNLOCKED' && (v.ownerId === me() || v.members.some((m) => m.userId === me() && m.isRecipient)),
  )
  const unread = messages.filter(m => m.eventType === 'UNLOCKED' && !m.read && inbox.has(m.vaultId)
    && received.some(v => v.vaultId === m.vaultId && v.unlockedAt === m.timestamp))
  return (
    <div className="space-y-6">
      <section>
        <p className="eyebrow">DIGITALWILL &nbsp; / &nbsp; INBOX</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold text-white">收件匣</h1>
          <button type="button" className="text-sm text-violet-200 disabled:opacity-50"
            disabled={saving || !unread.length} onClick={() => mark(unread)}>全部標記已讀</button>
        </div>
        <p className="mt-1 text-sm text-slate-400">顯示你建立或接收的已解鎖保管箱。</p>
      </section>
      {error && <p role="alert">{error}</p>}
      {loading && !data && <p className="text-sm text-slate-400">載入中…</p>}
      {data && received.length === 0 && <div className="glass p-10 text-center text-slate-400">目前沒有已解鎖的保管箱</div>}
      <ul className="space-y-3">
        {received.map((v) => (
          <li key={v.vaultId} className="glass overflow-hidden">
            <Link onClick={() => void mark(unread.filter(m => m.vaultId === v.vaultId))} to={`/vaults/${v.vaultId}`} className="flex items-center justify-between gap-4 p-4 hover:border-emerald-400/40">
              <div>
                <p className="font-medium text-white"><span className="mr-2 inline-flex align-middle text-emerald-300"><Icon type="UNLOCKED" /></span>{v.title} {inbox.has(v.vaultId) && <span className="unread-dot" aria-label="未讀"/>}</p>
                <p className="text-xs text-slate-400">
                  {v.files.length} 個檔案・{formatBytes(v.files.reduce((s, f) => s + f.fileSize, 0))}
                </p>
              </div>
              <span className="text-xs text-emerald-300">{v.unlockedAt ? `解鎖於 ${formatDate(v.unlockedAt)}` : ''}</span>
            </Link>
            {v.files.map(file => (
              <div key={file.fileId} className="flex items-center justify-between gap-3 border-t border-white/10 px-4 py-3">
                <FileInfo name={file.fileName} size={file.fileSize} />
                <DownloadButton id={v.vaultId} file={file} />
              </div>
            ))}
            <Receipts v={v} compact/>
          </li>
        ))}
      </ul>
    </div>
  )
}
