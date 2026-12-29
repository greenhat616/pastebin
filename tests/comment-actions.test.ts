import { beforeEach, it, expect, vi } from 'vitest'
import {
  createCommentAction,
  resolveCommentThreadAction,
  updateCommentAction,
  deleteCommentAction,
  listPasteMentionCandidatesAction
} from '@/actions/comments'
import {
  markNotificationReadAction,
  markAllNotificationsReadAction
} from '@/actions/notifications'

const { db, env, tag, session } = vi.hoisted(() => {
  const db = {
    paste: { findFirst: vi.fn() },
    user: { findMany: vi.fn() },
    comment: {
      findFirst: vi.fn(),
      createManyAndReturn: vi.fn(),
      updateManyAndReturn: vi.fn(),
      updateMany: vi.fn()
    },
    notification: { upsert: vi.fn(), deleteMany: vi.fn(), updateMany: vi.fn() },
    $queryRaw: vi.fn().mockResolvedValue([{ role: 1 }]),
    $transaction: vi.fn()
  }
  db.$transaction.mockImplementation((fn) => fn(db))
  return {
    db,
    env: { COMMENTS_PROVIDER: 'builtin' },
    tag: vi.fn(),
    session: vi.fn()
  }
})
vi.mock('server-only', () => ({}))
vi.mock('@/libs/prisma/client', () => ({
  default: db,
  appTable: (name: string) => name
}))
vi.mock('@/env.mjs', () => ({ env }))
vi.mock('@/libs/dal/auth', () => ({
  getCurrentSession: session,
  getCurrentUserAuthRecord: async () => ({ id: 'me' })
}))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('next/cache', () => ({ revalidateTag: tag }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key
}))

const input = {
  pasteId: 'p',
  content: 'hello',
  clientMutationId: crypto.randomUUID()
}
const change = { pasteId: 'p', commentId: '42', expectedVersion: 2 }
beforeEach(() => {
  vi.clearAllMocks()
  env.COMMENTS_PROVIDER = 'builtin'
  session.mockResolvedValue({ user: { id: 'me' }, session: { id: 'session' } })
  db.paste.findFirst.mockResolvedValue({ userId: 'owner', currentVersion: 4 })
  db.comment.findFirst.mockResolvedValue(null)
})
it('blocks anonymous, disabled and expired comment requests before querying users or comments', async () => {
  session.mockResolvedValueOnce(null)
  expect((await createCommentAction(input)).serverError?.code).toBe(
    'UNAUTHORIZED'
  )
  env.COMMENTS_PROVIDER = 'none'
  expect((await createCommentAction(input)).serverError?.code).toBe('NOT_FOUND')
  expect(db.paste.findFirst).not.toHaveBeenCalled()
  env.COMMENTS_PROVIDER = 'builtin'
  db.paste.findFirst.mockResolvedValue(null)
  expect(
    (await listPasteMentionCandidatesAction({ pasteId: 'p', query: '' }))
      .serverError?.code
  ).toBe('NOT_FOUND')
  expect((await deleteCommentAction(change)).serverError?.code).toBe(
    'NOT_FOUND'
  )
  expect(db.comment.updateMany).not.toHaveBeenCalled()
  expect(db.user.findMany).not.toHaveBeenCalled()
})
it('checks scoped mutation replays, validates the parent and inherits its root, recipient and file', async () => {
  const reply = {
    ...input,
    replyToCommentId: '42',
    targetFileId: 'forged',
    parentId: '17',
    replyToUserId: 'other'
  }
  expect((await createCommentAction(reply)).serverError?.code).toBe('NOT_FOUND')
  expect(db.comment.findFirst).toHaveBeenCalledWith({
    where: {
      pasteId: 'p',
      id: 42n,
      deletedAt: null,
      hiddenAt: null,
      OR: [{ parentId: null }, { parent: { hiddenAt: null } }],
      paste: expect.objectContaining({ deletedAt: null })
    }
  })
  expect(db.comment.createManyAndReturn).not.toHaveBeenCalled()
  const anchor = {
    targetFileId: 'f',
    targetFilename: 'a.ts',
    targetRevision: 2,
    lineStart: 2,
    lineEnd: 3,
    lineSide: null,
    anchorSnippet: 'two\nthree'
  }
  db.comment.findFirst
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({
      id: 42n,
      parentId: 1n,
      userId: 'bob',
      lineStart: 99
    })
    .mockResolvedValueOnce({ id: 1n, ...anchor })
  db.comment.createManyAndReturn.mockImplementation(({ data }) => [
    { ...data[0], id: 9007199254740993n }
  ])
  expect((await createCommentAction(reply)).data).toEqual({
    id: '9007199254740993'
  })
  expect(db.comment.createManyAndReturn.mock.calls[0][0].data[0]).toMatchObject(
    { ...anchor, userId: 'me', parentId: 1n, replyToUserId: 'bob' }
  )
  expect(tag).toHaveBeenCalledWith('paste-comments-p', { expire: 0 })
  db.comment.findFirst.mockResolvedValueOnce({ id: 9007199254740993n })
  expect((await createCommentAction(reply)).data?.id).toBe('9007199254740993')
  expect(db.comment.createManyAndReturn).toHaveBeenCalledTimes(1)
})
it('never touches notifications after a stale edit and deletes even read excerpts on removal', async () => {
  db.comment.updateManyAndReturn.mockResolvedValue([])
  expect(
    (await updateCommentAction({ ...change, content: 'new' })).serverError?.code
  ).toBe('CONFLICT')
  expect(db.notification.upsert).not.toHaveBeenCalled()
  expect(db.notification.deleteMany).not.toHaveBeenCalled()
  db.comment.updateMany.mockResolvedValue({ count: 1 })
  await deleteCommentAction(change)
  expect(db.comment.updateMany.mock.calls[0][0]).toMatchObject({
    where: { id: 42n, version: 2, userId: 'me', deletedAt: null },
    data: { deletedAt: expect.any(Date), content: '', mentions: [] }
  })
  expect(db.notification.deleteMany).toHaveBeenCalledWith({
    where: { pasteId: 'p', commentId: 42n }
  })
})
it('restricts read and bulk read to live notifications of the authenticated recipient', async () => {
  db.notification.updateMany.mockResolvedValue({ count: 1 })
  await markNotificationReadAction({ id: 'n' })
  await markAllNotificationsReadAction()
  const where = {
    recipientId: 'me',
    readAt: null,
    paste: { deletedAt: null },
    comment: { deletedAt: null }
  }
  expect(db.notification.updateMany.mock.calls[0][0].where).toMatchObject({
    ...where,
    id: 'n'
  })
  expect(db.notification.updateMany.mock.calls[1][0].where).toMatchObject(where)
})
it('validates the current revision and range and snapshots only eight authoritative lines', async () => {
  const line = {
    ...input,
    targetRevision: 4,
    targetFileId: 'file',
    lineStart: 2,
    lineEnd: 10,
    anchorSnippet: 'fake'
  }
  db.paste.findFirst.mockResolvedValue({
    userId: 'owner',
    currentVersion: 4,
    content: [
      {
        id: 'file',
        filename: 'a.ts',
        content: '1\r\n2\n3\n4\n5\n6\n7\n8\n9\n10'
      }
    ]
  })
  for (const patch of [
    { lineStart: 0 },
    { lineEnd: undefined },
    { lineEnd: 1 },
    { lineEnd: 53 },
    { targetRevision: undefined },
    { lineEnd: 11 },
    { targetRevision: 3 }
  ]) {
    expect(
      (await createCommentAction({ ...line, ...patch })).data
    ).toBeUndefined()
  }
  expect(db.comment.createManyAndReturn).not.toHaveBeenCalled()
  db.comment.createManyAndReturn.mockImplementation(({ data }) => [
    { ...data[0], id: 1n }
  ])
  expect((await createCommentAction(line)).data?.id).toBe('1')
  expect(db.comment.createManyAndReturn.mock.calls[0][0].data[0]).toMatchObject(
    {
      lineStart: 2,
      lineEnd: 10,
      anchorSnippet: '2\n3\n4\n5\n6\n7\n8\n9',
      targetRevision: 4,
      targetFilename: 'a.ts'
    }
  )
})
it('limits resolve and reopen to live versioned line roots of the initiator or paste owner', async () => {
  db.comment.updateMany
    .mockResolvedValueOnce({ count: 0 })
    .mockResolvedValue({ count: 1 })
  const request = { ...change, resolved: true }
  expect((await resolveCommentThreadAction(request)).serverError?.code).toBe(
    'CONFLICT'
  )
  expect(db.comment.updateMany.mock.calls[0][0]).toMatchObject({
    where: {
      id: 42n,
      pasteId: 'p',
      userId: 'me',
      parentId: null,
      lineStart: { not: null },
      version: 2,
      deletedAt: null
    },
    data: {
      resolvedById: 'me',
      resolvedAt: expect.any(Date),
      version: { increment: 1 }
    }
  })
  db.paste.findFirst.mockResolvedValue({ userId: 'me' })
  expect(
    (await resolveCommentThreadAction({ ...request, resolved: false })).data?.id
  ).toBe('42')
  expect(db.comment.updateMany.mock.calls[1][0].where).not.toHaveProperty(
    'userId'
  )
  expect(db.comment.updateMany.mock.calls[1][0].data).toMatchObject({
    resolvedAt: null,
    resolvedById: null
  })
})

vi.mock('@/libs/dal/settings', () => ({
  getSiteSettings: async () => ({
    mail: { value: { verification: 'optional' } },
    captcha: { version: 1, value: { actions: {} } }
  })
}))
