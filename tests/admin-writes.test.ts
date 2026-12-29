import { describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { available, localTime } from '@/app/(app)/admin/_components/commands'
import { writesEnabled } from '@/libs/dal/admin/console'
import { refresh, targetSchema } from '@/libs/services/admin/governance'
import { publishSchema } from '@/libs/services/admin/announcements'
import { revalidatePath, revalidateTag } from 'next/cache'

const env = vi.hoisted(() => ({
  ADMIN_CONSOLE_ENABLED: 'true',
  ADMIN_WRITES_ENABLED: 'true',
  COMMENTS_PROVIDER: 'builtin'
}))
vi.mock('@/env.mjs', () => ({ env }))
vi.mock('server-only', () => ({}))
vi.mock('@/libs/dal/admin/auth', () => ({}))
vi.mock('@/libs/dal/auth', () => ({}))
vi.mock('@/libs/prisma/client', () => ({}))
vi.mock('@/actions/admin/governance', () => ({}))
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn()
}))

describe('admin write contracts', () => {
  it('closes writes independently and gates remote comment providers', () => {
    expect(writesEnabled('comments')).toBe(true)
    env.COMMENTS_PROVIDER = 'giscus'
    expect(writesEnabled('comments')).toBe(false)
    expect(writesEnabled('users')).toBe(true)
    env.ADMIN_WRITES_ENABLED = 'false'
    for (const area of [
      'users',
      'pastes',
      'announcements',
      'comments'
    ] as const)
      expect(writesEnabled(area)).toBe(false)
    env.ADMIN_WRITES_ENABLED = 'true'
    env.ADMIN_CONSOLE_ENABLED = 'false'
    expect(writesEnabled('pastes')).toBe(false)
  })
  it('rejects hidden identity fields, missing reasons and email addresses in audit input', () => {
    const command = {
      targetId: '123',
      requestId: randomUUID(),
      reason: 'Reviewed',
      expectedUpdatedAt: new Date().toISOString()
    }
    expect(targetSchema.safeParse(command).success).toBe(true)
    for (const extra of [
      { actorId: 'another' },
      { reason: ' ' },
      { reason: 'person@example.invalid' },
      { reason: 'x'.repeat(301) }
    ]) {
      expect(targetSchema.safeParse({ ...command, ...extra }).success).toBe(
        false
      )
    }
    const notice = {
      ...command,
      pinned: false,
      title: 'Hi',
      content: 'Public copy',
      startsAt: null,
      endsAt: null
    }
    expect(publishSchema.safeParse(notice).success).toBe(true)
    expect(publishSchema.safeParse({ ...notice, content: ' ' }).success).toBe(
      false
    )
    expect(localTime('2026-12-29T16:00:00.000Z')).toBe('2026-12-30T00:00')
  })
  it('continues invalidating when one refresh fails after commit', () => {
    vi.mocked(revalidatePath).mockImplementationOnce(() => {
      throw new Error('refresh')
    })
    expect(refresh('pastes', 'p')).toEqual({ pending: true })
    for (const key of ['paste-p', 'paste-comments-p'])
      expect(revalidateTag).toHaveBeenCalledWith(key, { expire: 0 })
    expect(revalidatePath).toHaveBeenCalledWith('/dashboard/notifications')
    expect(revalidatePath).toHaveBeenCalledWith('/v/p')
  })
  it('offers no restoration for expired or author-deleted snippets', () => {
    const removed = {
      area: 'pastes' as const,
      id: 'x',
      userId: null,
      version: 2,
      updatedAt: '',
      expired: false,
      removed: true,
      deleted: true
    }
    expect(available(removed)).toEqual(['restore'])
    expect(available({ ...removed, expired: true })).toEqual([])
    expect(available({ ...removed, removed: false })).toEqual([])
  })
  it('allows only a thread review after a hidden root was erased', () => {
    const root = {
      area: 'comments' as const,
      id: '1',
      pasteId: 'p',
      userId: 'u',
      version: 3,
      deleted: true,
      hidden: true,
      root: true,
      excerpt: ''
    }
    expect(available(root)).toEqual(['unhide'])
    expect(available({ ...root, root: false })).toEqual([])
    expect(available({ ...root, hidden: false })).toEqual([])
  })
})
