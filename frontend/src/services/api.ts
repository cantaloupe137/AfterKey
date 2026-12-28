import type { CreateVaultInput, User, Vault } from '../types'
import { account } from './accounts'

const base = 'https://p3j73gemqg.execute-api.us-east-1.amazonaws.com'
const client = 'uc8aksio5b99hd6gt3vt5t54n'
const storage = 'afterkey.session'
type Session = { token: string; id: string; username: string; expires: number }
let session: Session | null = JSON.parse(sessionStorage.getItem(storage) || 'null')
if (session && session.expires <= Date.now()) session = null

export const me = () => session?.id || ''
export const username = () => session?.username || ''
export const now = Date.now
export function logout() {
  sessionStorage.removeItem(storage)
  session = null
  location.replace('/')
}

export async function login(user: string, pass: string, challenge?: string): Promise<string | undefined> {
  const operation = challenge ? 'RespondToAuthChallenge' : 'InitiateAuth'
  const payload = challenge
    ? { ChallengeName: 'NEW_PASSWORD_REQUIRED', Session: challenge, ChallengeResponses: { USERNAME: user, NEW_PASSWORD: pass } }
    : { AuthFlow: 'USER_PASSWORD_AUTH', AuthParameters: { USERNAME: user, PASSWORD: pass } }
  const res = await fetch('https://cognito-idp.us-east-1.amazonaws.com/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': 'AWSCognitoIdentityProviderService.' + operation },
    body: JSON.stringify({ ClientId: client, ...payload })
  })
  const data = await res.json()
  if (data.__type === 'UserNotConfirmedException') throw new Error('UserNotConfirmedException')
  if (data.ChallengeName === 'NEW_PASSWORD_REQUIRED') return data.Session
  const token = data.AuthenticationResult?.AccessToken
  if (!res.ok || !token) throw new Error(challenge ? '密碼不符合要求或驗證已逾時，請重新登入。' : '登入失敗，請檢查帳號、密碼或臨時密碼是否過期。')
  const claims = JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))
  session = { token, id: claims.sub, username: user, expires: claims.exp * 1000 }
  sessionStorage.setItem(storage, JSON.stringify(session))
}

async function request<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + session?.token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store', signal,
  })
  if (res.status === 401) logout()
  const data = await res.json()
  if (!res.ok) throw new Error(data.message || '雲端服務暫時無法使用')
  return data
}

const listeners = new Set<() => void>()
let version = 0
export const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
export const getVersion = () => version
let lastRefresh = 0
function refresh() {
  lastRefresh = Date.now()
  directory = undefined
  version++
  listeners.forEach(fn => fn())
}
setInterval(() => { if (session && !document.hidden) refresh() }, 30000)
window.addEventListener('focus', () => {
  if (session && Date.now() - lastRefresh > 5000) refresh()
})

let directory: Promise<User[]> | undefined
export function listUsers() {
  return directory ??= request<User[]>('/users').catch(err => { directory = undefined; throw err })
}
// The overview and inbox only use member IDs, roles and approval state.
export const listVaults = () => request<Vault[]>('/vaults')
const path = (id: string) => '/vaults/' + encodeURIComponent(id)
export async function invitation(id:string, body:Record<string,unknown>) {
  const result = await request<{token?:string;delivery?:'sns'|'gmail'|'unknown'}>(path(id)+'/invite',body,AbortSignal.timeout(25000))
  directory=undefined
  refresh()
  return result
}
export const changePassword = async (current:string,next:string) => {
  await account('ChangePassword',{AccessToken:session?.token,PreviousPassword:current,ProposedPassword:next})
}
export async function getVault(id: string) {
  const [vault, users] = await Promise.all([request<Vault>(path(id)), listUsers()])
  const names = new Map(users.map(user => [user.userId, user.name]))
  vault.members.forEach(m => { m.name = names.get(m.userId) ?? m.name })
  return vault
}
export async function createVault(input: CreateVaultInput) {
  const vault = await request<Vault>('/vaults', input)
  refresh()
  return vault
}
export const markNotificationsRead = (items: {vaultId:string; eventId:string}[]) =>
  request<{count:number}>('/vaults/notifications/read', {items})
async function action(id: string, op: string, body = {}) {
  try { return await request<Vault>(path(id)+'/'+op, body) }
  finally { refresh() }
}
export const approveVault = (id:string, revision?:string) => action(id, 'approve', {revision})

export type TrashItem = Pick<Vault,'title'|'vaultId'> & {
  deletedAt: string; purgeAt: string; previousStatus: Vault['status']
}
export const listTrash = () => request<TrashItem[]>('/vaults?trash=1')
export async function lifecycle(id: string, op: 'reopen'|'restore'|'trash'|'purge', deletedAt?: string) {
  await request(path(id)+'/'+op, {deletedAt, confirm: op === 'purge'})
  refresh()
}
export const sealVault = (id:string) => action(id, 'seal')
export const cancelVault = (id:string) => action(id, 'cancel')
export const receive = (id:string,unlockedAt:string|null) => action(id,'receive',{unlockedAt})
export const checkIn = (id:string, revision?:string, batch=false) => batch
  ? request(path(id)+'/check-in',{revision}) : action(id, 'check-in', {revision})
export const refreshVaults = refresh
export async function editDraft(id:string, title:string, description:string, rules:Vault['rules'], privateNote?:string, handoff?:Vault['handoff']) {
  await request(path(id)+'/edit',{title,description,rules,privateNote,handoff})
  refresh()
}

export async function downloadFile(id:string, fid:string) {
  const result = await request<{fileName:string;downloadUrl:string}>(path(id)+'/files/'+encodeURIComponent(fid), undefined, AbortSignal.timeout(15000))
  refresh()
  return result
}
export type Subscription = {state:'pending'|'active'|'off'; email?:string}
export const avatarRequest = (body?: {pixels: string} | {remove: true}) =>
  request<{image: string | null}>('/vaults/profile/avatar', body, AbortSignal.timeout(20000))
export const notifications = (email?:string) =>
  request<Subscription>('/vaults/notifications', email ? {email} : undefined)

async function cognitoProfile(name?: string) {
  const operation = name === undefined ? 'GetUser' : 'UpdateUserAttributes'
  const res = await fetch('https://cognito-idp.us-east-1.amazonaws.com/', {
    method: 'POST', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': 'AWSCognitoIdentityProviderService.' + operation },
    body: JSON.stringify({ AccessToken: session?.token,
      UserAttributes: name === undefined ? undefined : [{ Name: 'name', Value: name }] })
  })
  const data = await res.json()
  if (!res.ok) {
    if (data.__type === 'NotAuthorizedException') throw new Error('請重新登入，或確認帳號可讀寫個人資料。')
    throw new Error('無法存取個人資料，請稍後再試。')
  }
  return data as {UserAttributes?: {Name:string; Value:string}[]}
}

export async function getDisplayName() {
  const data = await cognitoProfile()
  return data.UserAttributes?.find(a => a.Name === 'name')?.Value || username()
}

export async function saveDisplayName(name: string) {
  name = name.trim()
  if (!name || name.length > 32 || /\p{C}/u.test(name)) throw new Error('請輸入 1 至 32 個可顯示的字元。')
  await cognitoProfile(name)
  refresh()
  return name
}

export async function sha256(file:Blob) {
  const hash = await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
}

async function uploadFile(id:string, file: File) {
  const info = { fileName:file.name, fileSize:file.size, sha256:await sha256(file) }
  const {fileId,uploadUrl} = await request<{fileId:string;uploadUrl:string}>(path(id)+'/upload',info)
  const res = await fetch(uploadUrl,{method:'PUT',headers:{'If-None-Match':'*','Content-Type':'application/octet-stream'},body:file})
  if (!res.ok) throw new Error('上傳失敗，請重新選取檔案。')
  await request(path(id)+'/files/confirm',{...info,fileId},AbortSignal.timeout(30000))
}

export async function uploadFiles(id: string, files: File[], progress: (text: string) => void) {
  const failed: File[] = []
  let done = 0
  const queue = files.slice()
  progress('上傳中 0 / ' + files.length)
  async function worker() {
    for (let file = queue.shift(); file; file = queue.shift()) {
      try { await uploadFile(id, file) }
      catch { failed.push(file) }
      progress('已處理 ' + (++done) + ' / ' + files.length)
    }
  }
  await Promise.all(Array.from({length: Math.min(3,files.length)},worker))
  refresh()
  return failed
}
