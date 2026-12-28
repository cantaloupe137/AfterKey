// 資料型別。欄位名稱對應 DynamoDB 的 Vaults / VaultMembers / VaultFiles / VaultEvents，
// rules 的 JSON 格式與 rule_engine（組員 C）共用。

export type VaultStatus = 'DRAFT' | 'LOCKED' | 'UNLOCKED' | 'CANCELLED'

export interface DateCondition {
  type: 'DATE'
  value: string // ISO 8601，例如 2028-06-15T00:00:00+08:00
}
export interface ApprovalCondition {
  type: 'APPROVAL'
  required: number
}
export interface InactivityCondition {
  type: 'INACTIVITY'
  days: number // 擁有者超過幾天未確認（check-in）
}
export type LeafCondition = DateCondition | ApprovalCondition | InactivityCondition

export interface RuleGroup {
  operator: 'AND' | 'OR'
  conditions: Rule[]
}
export type Rule = RuleGroup | LeafCondition

export interface User {
  userId: string
  name: string
  email: string
}

export interface VaultMember {
  receivedAt?: string
  confirmedAt?: string
  userId: string
  name: string
  canApprove: boolean
  isRecipient: boolean
  approved: boolean
  approvedAt: string | null
}

export interface VaultFile {
  sha256?: string
  fileId: string
  fileName: string
  fileSize: number
  uploadedAt: string
}

export interface VaultEvent {
  read?: boolean
  eventId: string
  eventType: string
  userId: string
  timestamp: string
  description: string
}

export interface Handoff { demo?:boolean; keepDays?:number; primary?:string; backup?:string; contact?:string }
export interface Vault {
  handoff?:Handoff
  expiresAt?:string
  invitations?: {id:string; email:string; until:number; canApprove:boolean}[]
  privateNote?: string
  checkInMembers?: string[]
  vaultId: string
  ownerId: string
  title: string
  description: string
  revision?: string
  status: VaultStatus
  rules: Rule
  createdAt: string
  unlockedAt: string | null
  lastCheckInAt: string | null
  members: VaultMember[]
  files: VaultFile[]
  events: VaultEvent[]
}

export interface CreateVaultInput {
  handoff?:Handoff
  privateNote?: string
  title: string
  description: string
  rules: Rule
  members: Array<{ userId: string; canApprove: boolean; isRecipient: boolean }>
  files: Array<{ fileName: string; fileSize: number }>
  seal: boolean // true：直接封存為 LOCKED；false：存成草稿
}
