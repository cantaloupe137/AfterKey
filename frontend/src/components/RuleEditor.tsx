import type { LeafCondition, RuleGroup } from '../types'
import { describeRule } from '../lib/rules'

const pad = (n: number) => String(n).padStart(2, '0')

function toLocalInput(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function defaultFor(type: LeafCondition['type']): LeafCondition {
  switch (type) {
    case 'DATE': {
      const d = new Date()
      d.setFullYear(d.getFullYear() + 1)
      d.setHours(0, 0, 0, 0)
      return { type: 'DATE', value: d.toISOString() }
    }
    case 'APPROVAL':
      return { type: 'APPROVAL', required: 2 }
    case 'INACTIVITY':
      return { type: 'INACTIVITY', days: 90 }
  }
}

const TYPE_LABEL: Record<LeafCondition['type'], string> = {
  DATE: '指定日期',
  APPROVAL: '多人同意',
  INACTIVITY: '長時間未確認',
}

const inputCls =
  'rounded-lg border border-white/10 bg-slate-900/70 px-3 py-1.5 text-sm text-white outline-none focus:border-violet-400'

interface Props {
  demo?:boolean
  value: RuleGroup
  onChange: (next: RuleGroup) => void
  approverCount: number
}

export default function RuleEditor({ value, onChange, approverCount, demo }: Props) {
  const conditions = value.conditions as LeafCondition[]

  const update = (i: number, c: LeafCondition) =>
    onChange({ ...value, conditions: conditions.map((x, idx) => (idx === i ? c : x)) })
  const remove = (i: number) => onChange({ ...value, conditions: conditions.filter((_, idx) => idx !== i) })
  const add = (type: LeafCondition['type']) => onChange({ ...value, conditions: [...conditions, defaultFor(type)] })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-slate-300">條件組合</span>
        <div className="inline-flex overflow-hidden rounded-lg border border-white/10">
          {(['AND', 'OR'] as const).map((op) => (
            <button
              key={op}
              type="button"
              onClick={() => onChange({ ...value, operator: op })}
              className={`px-4 py-1.5 text-sm transition ${
                value.operator === op ? 'bg-violet-500 text-white' : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {op === 'AND' ? '全部成立' : '任一成立'}
            </button>
          ))}
        </div>
      </div>

      <ul className="space-y-2">
        {conditions.map((c, i) => (
          <li key={i} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
            <select
              value={c.type}
              onChange={(e) => update(i, defaultFor(e.target.value as LeafCondition['type']))}
              className={inputCls}
              aria-label="條件類型"
            >
              {(Object.keys(TYPE_LABEL) as LeafCondition['type'][]).map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABEL[t]}
                </option>
              ))}
            </select>

            {c.type === 'DATE' && (
              <input
                type="datetime-local"
                value={toLocalInput(c.value)}
                onChange={(e) => {
                  const d = new Date(e.target.value)
                  update(i, { type: 'DATE', value: Number.isNaN(d.getTime()) ? '' : d.toISOString() })
                }}
                className={inputCls}
                aria-label="解鎖日期"
              />
            )}
            {c.type === 'APPROVAL' && (
              <label className="flex items-center gap-2 text-sm text-slate-300">
                至少
                <input
                  type="number"
                  min={1}
                  max={Math.max(approverCount, 1)}
                  value={c.required}
                  onChange={(e) => update(i, { type: 'APPROVAL', required: Number(e.target.value) })}
                  className={`${inputCls} w-20`}
                />
                人同意（有同意權共 {approverCount} 人）
              </label>
            )}
            {c.type === 'INACTIVITY' && (
              <label className="flex items-center gap-2 text-sm text-slate-300">
                擁有者
                <input
                  type="number"
                  min={1}
                  value={c.days}
                  onChange={(e) => update(i, { type: 'INACTIVITY', days: Number(e.target.value) })}
                  className={`${inputCls} w-24`}
                />
                {demo?'分鐘未確認，另加 1 分鐘緩衝期':'天未確認，另加 24 小時緩衝期'}
              </label>
            )}

            <button
              type="button"
              onClick={() => remove(i)}
              className="ml-auto text-sm text-rose-300 hover:text-rose-200"
              aria-label="刪除條件"
            >
              刪除
            </button>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(TYPE_LABEL) as LeafCondition['type'][]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => t==='INACTIVITY' && demo ? onChange({...value,conditions:[...conditions,{type:t,days:1}]}) : add(t)}
            className="rounded-lg border border-dashed border-white/20 px-3 py-1.5 text-sm text-slate-300 hover:border-violet-400 hover:text-white"
          >
            ＋ {TYPE_LABEL[t]}
          </button>
        ))}
      </div>

      {conditions.length > 0 && (
        <p className="rounded-lg bg-violet-500/10 px-3 py-2 text-sm text-violet-100">
          白話說明：{describeRule(value,demo)} 時解鎖
        </p>
      )}

      <details className="text-xs text-slate-400">
        <summary className="cursor-pointer">查看送給後端的規則 JSON</summary>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-black/40 p-3 text-cyan-200">{JSON.stringify(value, null, 2)}</pre>
      </details>
    </div>
  )
}
