import type { LeafCondition, Rule, RuleGroup } from '../types'

const DAY = 24 * 60 * 60 * 1000

export interface EvalContext {
  demo?:boolean
  now: number
  approvedCount: number
  lastCheckInAt: number // 從未確認時請傳入建立時間
}

export interface LeafStatus {
  rule: LeafCondition
  met: boolean
  title: string
  detail: string
}

export function isGroup(rule: Rule): rule is RuleGroup {
  return 'operator' in rule
}

export function formatDate(ms: number | string): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function formatDay(ms: number | string): string {
  return formatDate(ms).slice(0, 10)
}

/** 前端顯示用判定（鏡像 rule_engine，實際解鎖一律以後端為準）。 */
export function evaluateRule(rule: Rule, ctx: EvalContext): boolean {
  if (isGroup(rule)) {
    if (rule.conditions.length === 0) return false
    const results = rule.conditions.map((c) => evaluateRule(c, ctx))
    return rule.operator === 'AND' ? results.every(Boolean) : results.some(Boolean)
  }
  switch (rule.type) {
    case 'DATE':
      return ctx.now >= new Date(rule.value).getTime()
    case 'APPROVAL':
      return rule.required > 0 && ctx.approvedCount >= rule.required
    case 'INACTIVITY':
      return rule.days > 0 && ctx.now - ctx.lastCheckInAt >= (rule.days+1) * (ctx.demo?60000:DAY)
  }
}

export function collectLeaves(rule: Rule, ctx: EvalContext): LeafStatus[] {
  if (isGroup(rule)) return rule.conditions.flatMap((c) => collectLeaves(c, ctx))
  const met = evaluateRule(rule, ctx)
  switch (rule.type) {
    case 'DATE':
      return [{ rule, met, title: `日期到達 ${formatDay(rule.value)}`, detail: met ? '已到達' : '尚未到達' }]
    case 'APPROVAL':
      return [
        {
          rule,
          met,
          title: `至少 ${rule.required} 位成員同意`,
          detail: `目前 ${ctx.approvedCount} / ${rule.required}`,
        },
      ]
    case 'INACTIVITY': {
      const idle = Math.floor((ctx.now - ctx.lastCheckInAt) / (ctx.demo?60000:DAY))
      return [
        {
          rule,
          met,
          title: ctx.demo ? `擁有者 ${rule.days} 分鐘未確認＋1 分鐘緩衝` : `擁有者 ${rule.days} 天未確認＋24 小時緩衝`,
          detail: `已 ${Math.max(idle, 0)} ${ctx.demo?'分鐘':'天'}未確認`,
        },
      ]
    }
  }
}

export function describeRule(rule: Rule, demo=false): string {
  if (isGroup(rule)) {
    const sep = rule.operator === 'AND' ? '，且' : '，或'
    return rule.conditions.map(c=>describeRule(c,demo)).join(sep)
  }
  switch (rule.type) {
    case 'DATE':
      return `${formatDay(rule.value)} 之後`
    case 'APPROVAL':
      return `至少 ${rule.required} 人同意`
    case 'INACTIVITY':
      return demo ? `擁有者 ${rule.days} 分鐘未確認＋1 分鐘緩衝` : `擁有者 ${rule.days} 天未確認＋24 小時緩衝`
  }
}

/** 倒數用的目標日期：AND 取最晚、OR 取最早；沒有日期條件則回傳 null。 */
export function targetDate(rule: Rule): number | null {
  if (!isGroup(rule)) return rule.type === 'DATE' ? new Date(rule.value).getTime() : null
  const dates = rule.conditions.map(targetDate).filter((d): d is number => d !== null)
  if (dates.length === 0) return null
  return rule.operator === 'AND' ? Math.max(...dates) : Math.min(...dates)
}

/** 規則中要求的同意人數（取最大值）；沒有同意條件則為 null。 */
export function requiredApprovals(rule: Rule): number | null {
  if (isGroup(rule)) {
    const list = rule.conditions.map(requiredApprovals).filter((n): n is number => n !== null)
    return list.length ? Math.max(...list) : null
  }
  return rule.type === 'APPROVAL' ? rule.required : null
}

export function hasInactivity(rule: Rule): boolean {
  return isGroup(rule) ? rule.conditions.some(hasInactivity) : rule.type === 'INACTIVITY'
}

export function validateRule(rule: Rule, approverCount: number): string[] {
  const errors: string[] = []
  const walk = (r: Rule) => {
    if (isGroup(r)) {
      if (r.conditions.length === 0) errors.push('請至少加入一個解鎖條件')
      r.conditions.forEach(walk)
      return
    }
    if (r.type === 'DATE' && Number.isNaN(new Date(r.value).getTime())) errors.push('請選擇有效的解鎖日期')
    if (r.type === 'APPROVAL') {
      if (!Number.isInteger(r.required) || r.required < 1) errors.push('同意人數至少為 1')
      else if (r.required > approverCount) errors.push(`同意人數（${r.required}）不能超過有同意權的成員數（${approverCount}）`)
    }
    if (r.type === 'INACTIVITY' && (!Number.isInteger(r.days) || r.days < 1)) errors.push('未確認天數至少為 1')
  }
  walk(rule)
  return [...new Set(errors)]
}

export interface Countdown {
  days: number
  hours: number
  minutes: number
  seconds: number
}

export function splitCountdown(ms: number): Countdown {
  const t = Math.max(0, Math.floor(ms / 1000))
  return {
    days: Math.floor(t / 86400),
    hours: Math.floor((t % 86400) / 3600),
    minutes: Math.floor((t % 3600) / 60),
    seconds: t % 60,
  }
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`
  return `${(n / 1024 ** 3).toFixed(2)} GB`
}
