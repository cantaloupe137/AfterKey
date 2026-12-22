import { useRef, useState } from 'react'
import FileInfo from './FileInfo'
import { formatBytes } from '../lib/rules'

type Props = {
  files: File[]
  onChange: (files: File[]) => void
  disabled: boolean
  progress: string
}

export default function FileDrop({ files, onChange, disabled, progress }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [warning, setWarning] = useState('')
  function append(items: FileList | null) {
    if (disabled || !items?.length) return
    const next = files.slice()
    const errors = []
    for (const file of Array.from(items)) {
      if (!file.size || file.size > 25*1024*1024 || file.name.length > 150) {
        errors.push(file.name + '（空檔、超過 25 MiB 或檔名超過 150 字）')
      } else if (next.some(f => f.name === file.name && f.size === file.size && f.lastModified === file.lastModified)) {
        errors.push(file.name + '（已選取）')
      } else next.push(file)
    }
    setWarning(errors.length ? '未加入：' + errors.join('、') : '')
    onChange(next)
  }

  return <div className="mb-4 space-y-3">
    <input ref={input} hidden type="file" multiple disabled={disabled} onChange={e => {
      append(e.currentTarget.files)
      e.currentTarget.value = ''
    }} />
    <button type="button" aria-disabled={disabled} onClick={() => !disabled && input.current?.click()}
      onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = disabled ? 'none' : 'copy'; setOver(!disabled) }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); append(e.dataTransfer.files) }}
      className={`flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center transition-colors [&>*]:pointer-events-none ${over ? 'border-cyan-300 bg-cyan-400/15' : 'border-violet-300/40 bg-violet-400/5 hover:border-violet-300'}`}>
      <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="text-violet-200" aria-hidden="true">
        <path d="M12 3v12m-5-7 5-5 5 5M4 14v4a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-4"/>
      </svg>
      <span className="text-sm font-medium text-white">{over ? '放開即可加入' : '將檔案拖曳至此，或點選瀏覽檔案'}</span>
      <span className="text-xs text-slate-300">可一次選取多個檔案，每檔上限 25 MiB</span>
    </button>
    {warning && <p role="alert" className="break-all text-sm text-amber-200">{warning}</p>}
    {!!files.length && <>
      <p className="text-xs text-slate-300">已選取 {files.length} 個檔案 · {formatBytes(files.reduce((sum,f) => sum+f.size,0))}</p>
      <ul className="divide-y divide-white/10">
        {files.map((file, i) => <li key={i} className="flex items-center gap-2 py-2">
          <FileInfo name={file.name} size={file.size} />
          {!disabled && <button type="button" className="text-sm text-rose-200" aria-label={'移除 '+file.name}
            onClick={() => { onChange(files.filter(f => f !== file)); setWarning('') }}>移除</button>}
        </li>)}
      </ul>
    </>}
    {progress && <p role="status" className="text-sm text-cyan-200">{progress}</p>}
  </div>
}
