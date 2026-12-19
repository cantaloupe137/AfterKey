import type { User, Vault } from '../types'

const DAY = 24 * 60 * 60 * 1000

export const CURRENT_USER_ID = 'u001'

export const mockUsers: User[] = [
  { userId: 'u001', name: '林小安 (A)', email: 'a@example.com' },
  { userId: 'u002', name: '陳小柏 (B)', email: 'b@example.com' },
  { userId: 'u003', name: '王小晴 (C)', email: 'c@example.com' },
  { userId: 'u004', name: '張小迪 (D)', email: 'd@example.com' },
]

const nameOf = (id: string) => mockUsers.find((u) => u.userId === id)?.name ?? id

function member(userId: string, opts: { approved?: boolean; approvedAt?: string; canApprove?: boolean; isRecipient?: boolean } = {}) {
  return {
    userId,
    name: nameOf(userId),
    canApprove: opts.canApprove ?? true,
    isRecipient: opts.isRecipient ?? true,
    approved: opts.approved ?? false,
    approvedAt: opts.approvedAt ?? null,
  }
}

/** 以 base（建立種子資料的當下時間）為基準產生假資料。 */
export function buildSeed(base: number): Vault[] {
  const iso = (offsetDays: number, extraMs = 0) => new Date(base + offsetDays * DAY + extraMs).toISOString()

  return [
    {
      vaultId: 'v001',
      ownerId: 'u001',
      title: '時光膠囊',
      description: '畢業後一起打開的影片',
      status: 'LOCKED',
      rules: {
        operator: 'AND',
        conditions: [
          { type: 'DATE', value: '2028-06-15T00:00:00+08:00' },
          { type: 'APPROVAL', required: 3 },
        ],
      },
      createdAt: iso(-5),
      unlockedAt: null,
      lastCheckInAt: iso(-5),
      members: [
        member('u001', { approved: true, approvedAt: iso(-4) }),
        member('u002', { approved: true, approvedAt: iso(-3) }),
        member('u003'),
        member('u004'),
      ],
      files: [{ fileId: 'f001', fileName: 'graduation.mp4', fileSize: 182_400_000, uploadedAt: iso(-5, 120_000) }],
      events: [
        { eventId: 'e001', eventType: 'CREATED', userId: 'u001', timestamp: iso(-5), description: '建立保管箱' },
        { eventId: 'e002', eventType: 'FILE_UPLOADED', userId: 'u001', timestamp: iso(-5, 120_000), description: '上傳 graduation.mp4' },
        { eventId: 'e003', eventType: 'MEMBERS_INVITED', userId: 'u001', timestamp: iso(-5, 300_000), description: '邀請 3 位成員' },
        { eventId: 'e004', eventType: 'SEALED', userId: 'u001', timestamp: iso(-5, 360_000), description: '保管箱封存' },
        { eventId: 'e005', eventType: 'APPROVED', userId: 'u001', timestamp: iso(-4), description: '林小安 (A) 同意解鎖' },
        { eventId: 'e006', eventType: 'APPROVED', userId: 'u002', timestamp: iso(-3), description: '陳小柏 (B) 同意解鎖' },
      ],
    },
    {
      vaultId: 'v002',
      ownerId: 'u001',
      title: '給家人的備份',
      description: '重要文件與一封信。若我長時間沒有確認，或兩位家人同意，就交給他們。',
      status: 'LOCKED',
      rules: {
        operator: 'OR',
        conditions: [
          { type: 'INACTIVITY', days: 90 },
          { type: 'APPROVAL', required: 2 },
        ],
      },
      createdAt: iso(-30),
      unlockedAt: null,
      lastCheckInAt: iso(-20),
      members: [
        member('u001', { canApprove: false, isRecipient: false }),
        member('u003', { approved: true, approvedAt: iso(-10) }),
        member('u004'),
      ],
      files: [
        { fileId: 'f002', fileName: 'letter.pdf', fileSize: 420_000, uploadedAt: iso(-30, 60_000) },
        { fileId: 'f003', fileName: 'documents.zip', fileSize: 12_800_000, uploadedAt: iso(-30, 120_000) },
      ],
      events: [
        { eventId: 'e101', eventType: 'CREATED', userId: 'u001', timestamp: iso(-30), description: '建立保管箱' },
        { eventId: 'e102', eventType: 'SEALED', userId: 'u001', timestamp: iso(-30, 600_000), description: '保管箱封存' },
        { eventId: 'e103', eventType: 'APPROVED', userId: 'u003', timestamp: iso(-10), description: '王小晴 (C) 同意解鎖' },
        { eventId: 'e104', eventType: 'CHECK_IN', userId: 'u001', timestamp: iso(-20), description: '擁有者完成定期確認' },
      ],
    },
    {
      vaultId: 'v003',
      ownerId: 'u002',
      title: '聖誕交換禮物',
      description: '社團交換禮物的抽籤名單與願望清單，日期到了且兩人同意後公布',
      status: 'UNLOCKED',
      rules: {
        operator: 'AND',
        conditions: [
          { type: 'DATE', value: new Date(base - 12 * DAY).toISOString() },
          { type: 'APPROVAL', required: 2 },
        ],
      },
      createdAt: iso(-60),
      unlockedAt: iso(-10),
      lastCheckInAt: iso(-60),
      members: [
        member('u001', { approved: true, approvedAt: iso(-11) }),
        member('u002', { approved: true, approvedAt: iso(-10, -3_600_000) }),
        member('u003'),
      ],
      files: [
        { fileId: 'f004', fileName: 'gift-draw.xlsx', fileSize: 48_000, uploadedAt: iso(-60) },
        { fileId: 'f005', fileName: 'wishlist.pdf', fileSize: 1_200_000, uploadedAt: iso(-60) },
      ],
      events: [
        { eventId: 'e201', eventType: 'CREATED', userId: 'u002', timestamp: iso(-60), description: '建立保管箱' },
        { eventId: 'e202', eventType: 'SEALED', userId: 'u002', timestamp: iso(-60, 300_000), description: '保管箱封存' },
        { eventId: 'e203', eventType: 'UNLOCKED', userId: 'system', timestamp: iso(-10), description: '條件成立，系統自動解鎖' },
        { eventId: 'e204', eventType: 'NOTIFIED', userId: 'system', timestamp: iso(-10, 5_000), description: '已寄送 Email 通知' },
      ],
    },
    {
      vaultId: 'v004',
      ownerId: 'u001',
      title: '未來的自己',
      description: '還在整理中的草稿',
      status: 'DRAFT',
      rules: { operator: 'AND', conditions: [{ type: 'DATE', value: '2030-01-01T00:00:00+08:00' }] },
      createdAt: iso(-1),
      unlockedAt: null,
      lastCheckInAt: null,
      members: [member('u001', { canApprove: false, isRecipient: true })],
      files: [],
      events: [{ eventId: 'e301', eventType: 'CREATED', userId: 'u001', timestamp: iso(-1), description: '建立草稿' }],
    },
  ]
}
