// 離線展示用，正式版不載入。
// 所有函式都回傳 Promise，簽名刻意對應 docs 的 REST API（GET /vaults、POST /vaults/{id}/approve ...），
// 之後串接 API Gateway 時只要把函式內容換成 fetch，頁面程式不用改。

import { CURRENT_USER_ID, buildSeed, mockUsers } from '../mocks/data'
import { evaluateRule } from '../lib/rules'
import type { CreateVaultInput, User, Vault, VaultEvent } from '../types'

const STORAGE_KEY = 'afterkey.mock.v1'
const LATENCY_MS = 120

interface Db {
  vaults: Vault[]
  clockOffsetMs: number
  seq: number
  currentUserId: string
}

function load(): Db {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { currentUserId: CURRENT_USER_ID, ...(JSON.parse(raw) as Partial<Db>) } as Db
  } catch {
    // 忽略損毀的資料，重新建立
  }
  return { vaults: buildSeed(Date.now()), clockOffsetMs: 0, seq: 1000, currentUserId: CURRENT_USER_ID }
}

let db: Db = load()

/** 目前登入的使用者 ID（假資料版可在畫面右上角切換）。 */
export const me = (): string => db.currentUserId
let version = 0
const listeners = new Set<() => void>()

function commit() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db))
  } catch {
    // localStorage 不可用時只在記憶體中運作
  }
  version += 1
  listeners.forEach((fn) => fn())
}

const delay = <T,>(value: T): Promise<T> =>
  new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), LATENCY_MS))

/** 目前時間（含展示用的模擬時間偏移）。 */
export function now(): number {
  return Date.now() + db.clockOffsetMs
}

export const getClockOffset = () => db.clockOffsetMs
export const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export const getVersion = () => version

function nextId(prefix: string): string {
  db.seq += 1
  return `${prefix}${db.seq}`
}

function addEvent(v: Vault, eventType: string, userId: string, description: string): void {
  const e: VaultEvent = {
    eventId: nextId('e'),
    eventType,
    userId,
    timestamp: new Date(now()).toISOString(),
    description,
  }
  v.events.push(e)
}

/** 模擬 EventBridge 定期檢查 + 成員同意時的即時判定。真正的判定在後端 Lambda。 */
function evaluateAll(): void {
  for (const v of db.vaults) {
    if (v.status !== 'LOCKED') continue
    const ok = evaluateRule(v.rules, {
      now: now(),
      approvedCount: v.members.filter((m) => m.approved).length,
      lastCheckInAt: new Date(v.lastCheckInAt ?? v.createdAt).getTime(),
    })
    if (ok) {
      v.status = 'UNLOCKED'
      v.unlockedAt = new Date(now()).toISOString()
      addEvent(v, 'UNLOCKED', 'system', '條件成立，系統自動解鎖')
      addEvent(v, 'NOTIFIED', 'system', '已寄送 Email 通知給接收者')
    }
  }
}

function findVault(id: string): Vault {
  const v = db.vaults.find((x) => x.vaultId === id)
  if (!v) throw new Error('找不到這個保管箱')
  return v
}

const isVisible = (v: Vault) => v.ownerId === me() || v.members.some((m) => m.userId === me())

// ---- 對應 REST API ----

export const getCurrentUser = (): Promise<User> =>
  delay(mockUsers.find((u) => u.userId === me()) as User)

export function switchUser(userId: string): void {
  if (!mockUsers.some((u) => u.userId === userId)) return
  db.currentUserId = userId
  commit()
}

export const listUsers = (): Promise<User[]> => delay(mockUsers)

/** GET /vaults */
export const listVaults = (): Promise<Vault[]> => {
  evaluateAll()
  return delay(db.vaults.filter(isVisible).sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
}

/** GET /vaults/{id} */
export const getVault = (id: string): Promise<Vault> => {
  evaluateAll()
  return delay(findVault(id))
}

/** POST /vaults */
export async function createVault(input: CreateVaultInput): Promise<Vault> {
  const ts = new Date(now()).toISOString()
  const owner = mockUsers.find((u) => u.userId === me()) as User
  const ids = new Set(input.members.map((m) => m.userId))
  const members = mockUsers
    .filter((u) => ids.has(u.userId) || u.userId === owner.userId)
    .map((u) => {
      const picked = input.members.find((m) => m.userId === u.userId)
      return {
        userId: u.userId,
        name: u.name,
        canApprove: picked?.canApprove ?? false,
        isRecipient: picked?.isRecipient ?? false,
        approved: false,
        approvedAt: null,
      }
    })
  const vault: Vault = {
    vaultId: nextId('v'),
    ownerId: owner.userId,
    title: input.title.trim(),
    description: input.description.trim(),
    status: input.seal ? 'LOCKED' : 'DRAFT',
    rules: input.rules,
    createdAt: ts,
    unlockedAt: null,
    lastCheckInAt: ts,
    members,
    files: input.files.map((f) => ({ fileId: nextId('f'), fileName: f.fileName, fileSize: f.fileSize, uploadedAt: ts })),
    events: [],
  }
  addEvent(vault, 'CREATED', owner.userId, input.seal ? '建立保管箱' : '建立草稿')
  vault.files.forEach((f) => addEvent(vault, 'FILE_UPLOADED', owner.userId, `上傳 ${f.fileName}`))
  if (members.length > 1) addEvent(vault, 'MEMBERS_INVITED', owner.userId, `邀請 ${members.length - 1} 位成員`)
  if (input.seal) addEvent(vault, 'SEALED', owner.userId, '保管箱封存')
  db.vaults.push(vault)
  evaluateAll()
  commit()
  return delay(vault)
}

/** POST /vaults/{id}/seal */
export async function sealVault(id: string): Promise<Vault> {
  const v = findVault(id)
  if (v.status !== 'DRAFT') throw new Error('只有草稿可以封存')
  v.status = 'LOCKED'
  v.lastCheckInAt = new Date(now()).toISOString()
  addEvent(v, 'SEALED', me(), '保管箱封存')
  evaluateAll()
  commit()
  return delay(v)
}

/** POST /vaults/{id}/approve */
export async function approveVault(id: string): Promise<Vault> {
  const v = findVault(id)
  if (v.status !== 'LOCKED') throw new Error('這個保管箱目前不能同意解鎖')
  const m = v.members.find((x) => x.userId === me())
  if (!m || !m.canApprove) throw new Error('你沒有同意權')
  if (m.approved) throw new Error('你已經同意過了')
  m.approved = true
  m.approvedAt = new Date(now()).toISOString()
  addEvent(v, 'APPROVED', me(), `${m.name} 同意解鎖`)
  evaluateAll()
  commit()
  return delay(v)
}

/** POST /vaults/{id}/cancel */
export async function cancelVault(id: string): Promise<Vault> {
  const v = findVault(id)
  if (v.ownerId !== me()) throw new Error('只有擁有者可以取消')
  if (v.status === 'UNLOCKED' || v.status === 'CANCELLED') throw new Error('這個保管箱無法取消')
  v.status = 'CANCELLED'
  addEvent(v, 'CANCELLED', me(), '擁有者取消保管箱')
  commit()
  return delay(v)
}

/** POST /check-in */
export async function checkIn(id: string): Promise<Vault> {
  const v = findVault(id)
  if (v.ownerId !== me()) throw new Error('只有擁有者可以定期確認')
  if (v.status !== 'LOCKED') throw new Error('只有封存中的保管箱需要確認')
  v.lastCheckInAt = new Date(now()).toISOString()
  addEvent(v, 'CHECK_IN', me(), '擁有者完成定期確認')
  commit()
  return delay(v)
}

/** GET /vaults/{id}/files/{fileId}：解鎖後才能取得，這裡回傳假內容。 */
export async function downloadFile(id: string, fileId: string): Promise<{ fileName: string; content: string }> {
  const v = findVault(id)
  if (v.status !== 'UNLOCKED') throw new Error('保管箱尚未解鎖')
  const m = v.members.find((x) => x.userId === me())
  if (v.ownerId !== me() && !m?.isRecipient) throw new Error('你不是這個保管箱的接收者')
  const f = v.files.find((x) => x.fileId === fileId)
  if (!f) throw new Error('找不到檔案')
  return delay({ fileName: f.fileName, content: `DigitalWill 假資料檔案：${f.fileName}\n（串接 S3 後會改為預先簽署的下載網址）\n` })
}

// ---- 展示用控制台 ----

/** 推進模擬時間（只影響前端假資料，並立即重新判定）。 */
export function advanceClock(ms: number): void {
  db.clockOffsetMs += ms
  evaluateAll()
  commit()
}

export function resetMock(): void {
  db = { vaults: buildSeed(Date.now()), clockOffsetMs: 0, seq: 1000, currentUserId: db.currentUserId }
  commit()
}
