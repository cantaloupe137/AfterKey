import { formatBytes } from '../lib/rules'

// Glyphs use a 24 × 24 grid. Extensions describe the name only, never file contents.
const types = [
  ['PDF', 'pdf', 'text-rose-300', 'M6 21H4V3h11l5 5v13H6 M14 3v6h6 M7 18c4-4 6-12 4-11s1 10 6 9-6-4-10 2'],
  ['文書', 'doc docx docm odt rtf pages', 'text-blue-300', 'M4 5l4 14 4-10 4 10 4-14'],
  ['試算表', 'xls xlsx xlsm ods numbers csv tsv', 'text-emerald-300', 'M3 4h18v16H3z M3 9h18M3 14h18M9 9v11M15 9v11'],
  ['簡報', 'ppt pptx pptm pps ppsx odp key', 'text-orange-300', 'M2 4h20M4 4v12h16V4M12 16v5m-4 0h8M7 12l4-4 3 3 3-3'],
  ['圖片', 'jpg jpeg png gif webp avif heic heif bmp tif tiff ico svg raw dng', 'text-cyan-300', 'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2z M3 17l5-5 4 4 5-6 4 5 M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0'],
  ['影片', 'mp4 mov avi webm mkv m4v mpg mpeg wmv flv 3gp', 'text-violet-300', 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2z M10 8l6 4-6 4z'],
  ['音訊', 'mp3 wav flac ogg m4a aac opus wma aiff mid', 'text-pink-300', 'M9 17V6l11-3v11M9 10l11-3 M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M20 14a3 3 0 1 1-6 0 3 3 0 1 1 6 0'],
  ['壓縮檔', 'zip rar 7z tar gz bz2 xz tgz zst cab', 'text-amber-300', 'M4 3h16v18H4z M10 3v2h4v3h-4v3h4v3 M10 14h4v4h-4z'],
  ['文字', 'txt md markdown log srt vtt', 'text-sky-200', 'M4 5h16M4 10h12M4 15h16M4 20h9'],
  ['程式碼', 'py js jsx ts tsx vue html css scss c h cpp cs java php sh sql go rs rb swift kt json xml yaml yml toml ipynb', 'text-teal-300', 'M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16'],
  ['設計稿', 'fig psd ai eps sketch xd indd', 'text-fuchsia-300', 'M3 3l6 15 9-9z M3 3l8 8 M9 18l3 3 9-9-3-3 M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0'],
  ['電子書', 'epub mobi azw azw3', 'text-lime-300', 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14'],
  ['資料庫', 'db sqlite sqlite3 mdb accdb', 'text-indigo-300', 'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6 M4 12a8 3 0 0 0 16 0'],
  ['應用程式', 'exe msi apk dmg deb rpm appimage', 'text-yellow-300', 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'],
]
const fallback = ['一般檔案', '', 'text-slate-300', 'M5 3h9l5 5v13H5z M14 3v6h5M9 13h6M9 17h4']
const byExtension = new Map(types.flatMap(type => type[1].split(' ').map(ext => [ext, type] as const)))

export default function FileInfo({ name, size }: { name: string; size: number }) {
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 ? name.slice(dot + 1).trim().toLowerCase() : ''
  const [label, , color, path] = byExtension.get(ext) ?? fallback

  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <span aria-hidden="true" className={`grid size-10 shrink-0 place-items-center rounded-xl bg-current/10 ring-1 ring-current/20 ring-inset ${color}`}>
        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d={path} />
        </svg>
      </span>
      <div className="min-w-0">
        <p className="break-all text-sm text-slate-100"><bdi>{name}</bdi></p>
        <p className="mt-0.5 text-xs text-slate-400">
          <span className={color}>{label}</span> · {formatBytes(size)}
        </p>
      </div>
    </div>
  )
}
