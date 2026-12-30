import { expect, it, vi } from 'vitest'
import { listRequest } from '@/libs/dal/admin/pagination'
import { getAdminOverview } from '@/libs/dal/admin/overview'
import { listAdminUsers } from '@/libs/dal/admin/users'
import { listAdminPastes } from '@/libs/dal/admin/pastes'
import { listAdminComments } from '@/libs/dal/admin/comments'
import { listAdminAnnouncements } from '@/libs/dal/admin/announcements'
import {
  getDisplaySettings,
  getSystemStatus,
  getMailSettings,
  getCaptchaSettings
} from '@/libs/dal/admin/tasks'

const { guard, env, read, pending } = vi.hoisted(() => ({
  guard: vi.fn(),
  read: vi.fn(),
  pending: vi.fn(),
  env: { ADMIN_CONSOLE_ENABLED: 'true' }
}))
vi.mock('server-only', () => ({}))
vi.mock('@/libs/prisma/client', () => ({
  default: {
    $queryRaw: async () => [],
    adminAuditLog: { findFirst: async () => null }
  }
}))
vi.mock('@/libs/dal/settings', () => ({ readSettingFromPrimary: read }))
vi.mock('@/libs/services/tasks/refresh', () => ({
  listPendingRequests: pending
}))
vi.mock('@/libs/dal/admin/auth', () => ({ requireAdmin: guard }))
vi.mock('@/env.mjs', () => ({ env }))

it('guards all console reads before database access, including when disabled', async () => {
  for (const query of [
    getAdminOverview,
    listAdminUsers,
    listAdminPastes,
    listAdminComments,
    listAdminAnnouncements,
    getSystemStatus,
    getDisplaySettings,
    getMailSettings,
    getCaptchaSettings
  ]) {
    guard.mockRejectedValueOnce(new Error('denied'))
    await expect(query({})).rejects.toThrow('denied')
    env.ADMIN_CONSOLE_ENABLED = 'false'
    await expect(query({})).rejects.toMatchObject({ code: 'FORBIDDEN' })
    env.ADMIN_CONSOLE_ENABLED = 'true'
  }
  expect(guard).toHaveBeenCalledTimes(18)
})

it('keysets by time and id without depending on the cursor row', () => {
  const createdAt = new Date('2026-01-01T10:00:00Z')
  const filters = ['all', 'hidden'] as const
  const request = listRequest('comments', filters, {
    limit: '2',
    filter: 'hidden'
  })
  expect(request.query.take).toBe(3)
  const { items, nextCursor } = request.page(
    [3n, 2n, 1n].map((id) => ({ id, createdAt }))
  )
  expect(items.map((row) => row.id)).toEqual([3n, 2n])
  const cursor = nextCursor!
  const next = listRequest('comments', filters, { cursor, filter: 'hidden' })
  expect(next.boundary(BigInt)).toEqual({
    OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: 2n } }]
  })
  expect(listRequest('comments', filters, { cursor }).hasCursor).toBe(false)
  expect(
    listRequest('users', filters, { cursor, filter: 'hidden' }).hasCursor
  ).toBe(false)
  expect(listRequest('comments', filters, { limit: '999' }).query.take).toBe(
    101
  )
  for (const id of ['1e3', '-1', '9223372036854775808', '0']) {
    const cursor = Buffer.from(
      'comments:all|' + createdAt.toISOString() + '|' + id
    ).toString('base64url')
    expect(listRequest('comments', filters, { cursor }).hasCursor).toBe(false)
  }
})

it('keeps system tasks and primary setting reads separate', async () => {
  guard.mockResolvedValue({ user: { emailVerified: false } })
  pending.mockResolvedValue([])
  read.mockResolvedValue({
    version: 1,
    value: { limits: { resetPerAddressHour: 5 } }
  })
  await getSystemStatus()
  expect(read).not.toHaveBeenCalled()
  await getMailSettings()
  await getDisplaySettings()
  await getCaptchaSettings()
  expect(read.mock.calls).toEqual([['mail'], ['display'], ['captcha']])
  expect(pending).toHaveBeenCalledOnce()
})
