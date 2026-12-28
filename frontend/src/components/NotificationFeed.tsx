import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { listVaults, markNotificationsRead, me } from '../services/api'
import { useApi } from '../services/useApi'
import { useFeedback } from './Feedback'

function useFeedData() {
  const result = useApi(listVaults)
  const { notify } = useFeedback()
  const [saved, setSaved] = useState<Set<string>>(new Set())
  const [writes, setWrites] = useState(0)
  const { messages, inbox } = useMemo(() => {
    const inbox = new Set<string>()
    const messages = (result.data ?? []).flatMap(v => {
      const recipient = v.ownerId === me() || v.members.some(m => m.userId === me() && m.isRecipient)
      return v.events.flatMap(event => {
        const { eventType, timestamp, eventId } = event
        const unlocked = eventType === 'UNLOCKED'
        if (eventType==='EMERGENCY' && me()!==v.handoff?.contact && me()!==v.ownerId) return []
        if (!unlocked && (event.userId === me() || !['RECEIVED','EMERGENCY','BACKUP_ACTIVE','APPROVED','SEALED','REOPEN','CANCELLED','MEMBER_CHECK_IN'].includes(eventType))) return []
        const key = v.vaultId + '/' + eventId
        const read = !!event.read || saved.has(key)
        if (unlocked && recipient && !read && v.status === 'UNLOCKED' && timestamp === v.unlockedAt) inbox.add(v.vaultId)
        return [{ key, read, vaultId:v.vaultId, title:v.title, eventId, timestamp, eventType,
          text:unlocked ? '保管箱已解鎖' : eventType === 'MEMBER_CHECK_IN'
            ? (v.members.find(m => m.userId === event.userId)?.name ?? '成員') + ' 已簽到' : event.description }]
      })
    }).sort((a,b) => b.timestamp.localeCompare(a.timestamp))
    return { messages, inbox }
  }, [result.data, saved])

  async function mark(items: typeof messages) {
    const pending = items.filter(item => !item.read)
    if (!pending.length) return
    setWrites(n => n + 1)
    try {
      for (let i = 0; i < pending.length; i += 40) {
        const batch = pending.slice(i, i + 40)
        await markNotificationsRead(batch.map(({vaultId,eventId}) => ({vaultId,eventId})))
        setSaved(old => new Set([...old, ...batch.map(m => m.key)]))
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : '無法標記已讀，請稍後再試。','danger')
    } finally {
      setWrites(n => n - 1)
    }
  }
  return { ...result, messages, inbox, saving:writes > 0, mark, unread:messages.filter(m => !m.read).length }
}

const Context = createContext<ReturnType<typeof useFeedData> | null>(null)
export function NotificationFeed({ children }: { children: ReactNode }) {
  const value = useFeedData()
  return <Context.Provider value={value}>{children}</Context.Provider>
}
export function useFeed() {
  const value = useContext(Context)
  if (!value) throw new Error('Missing notification feed')
  return value
}

export function Badge({ count }: { count: number }) {
  return count > 0 ? <span className="unread-badge" aria-label={count+' 則未讀'}>{count > 99 ? '99+' : count}</span> : null
}
