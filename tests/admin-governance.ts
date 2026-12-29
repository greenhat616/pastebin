import { randomUUID } from 'node:crypto'
import { expect, vi } from 'vitest'
import { revalidateTag } from 'next/cache'
import * as actions from '@/actions/admin/governance'
import { deletePasteAction, getRevisionDiffTokensAction } from '@/actions/paste'
import { env } from '@/env.mjs'
import { moderatePaste } from '@/libs/services/admin/pastes'
import db from '@/libs/prisma/client'
import { getLiveAnnouncement } from '@/libs/dal/announcements'
import {
  getVisibleRenderedPaste,
  getVisibleRawPasteById,
  getPasteRevisions
} from '@/libs/dal/paste'
import { myRemovedPastes } from '@/libs/dal/removed'
import {
  getUnreadNotificationCount,
  listUserNotifications
} from '@/libs/dal/notifications'

type Run = <T>(fn: () => Promise<T>) => Promise<T>
export async function checkGovernance({
  admin,
  owner,
  pasteId,
  userId,
  recipientId,
  rootId
}: {
  admin: Run
  owner: Run
  pasteId: string
  userId: string
  recipientId: string
  rootId: string
}) {
  const reason = randomUUID()
  const evidence = () => ({ requestId: randomUUID(), reason })
  const paste = () => db.paste.findUniqueOrThrow({ where: { id: pasteId } })
  const target = async () => ({
    ...evidence(),
    targetId: pasteId,
    expectedUpdatedAt: (await paste()).updatedAt.toISOString()
  })
  const root = BigInt(rootId)
  const data = { userId, pasteId, content: 'redacted', parentId: root }
  const reply = await db.comment.create({ data })
  await db.notification.create({
    data: {
      recipientId,
      actorId: userId,
      pasteId,
      commentId: reply.id,
      type: 'REPLY_TO_COMMENT'
    }
  })
  const unread = () => getUnreadNotificationCount(recipientId)
  const diff = () => getRevisionDiffTokensAction({ pasteId, version: 2 })
  try {
    const first = await target()
    expect(
      (await owner(() => actions.removePaste(first))).serverError?.code
    ).toBe('FORBIDDEN')
    Object.assign(env, { ADMIN_WRITES_ENABLED: 'false' })
    expect(
      (await admin(() => actions.removePaste(first))).serverError?.code
    ).toBe('FORBIDDEN')
    Object.assign(env, { ADMIN_WRITES_ENABLED: 'true' })
    // Bypass action validation to force the final audit INSERT to fail in PostgreSQL.
    await expect(
      admin(() => moderatePaste({ ...first, reason: 'a'.repeat(301) }, false))
    ).rejects.toThrow()
    expect((await paste()).deletedAt).toBeNull()
    expect(await getVisibleRenderedPaste(pasteId)).not.toBeNull()
    expect(await getVisibleRawPasteById(pasteId)).not.toBeNull()
    expect((await diff()).data).toBeTruthy()
    expect(
      (await listUserNotifications(recipientId, 'all')).items
    ).toHaveLength(1)
    expect(await unread()).toBe(1)
    vi.mocked(revalidateTag).mockClear()
    expect((await admin(() => actions.removePaste(first))).data?.pending).toBe(
      false
    )
    expect(revalidateTag).toHaveBeenCalledWith('paste-' + pasteId, {
      expire: 0
    })
    expect(revalidateTag).toHaveBeenCalledWith('paste-comments-' + pasteId, {
      expire: 0
    })
    const row = await paste()
    expect(row.adminRemovedAt).toEqual(row.deletedAt)
    expect(await getVisibleRenderedPaste(pasteId)).toBeNull()
    expect(await getVisibleRawPasteById(pasteId)).toBeNull()
    expect(await getPasteRevisions(pasteId)).toEqual([])
    expect((await diff()).serverError?.code).toBe('NOT_FOUND')
    expect((await listUserNotifications(recipientId, 'all')).items).toEqual([])
    expect(await unread()).toBe(0)
    expect(
      (await admin(() => actions.restorePaste({ ...first, ...evidence() })))
        .serverError?.code
    ).toBe('CONFLICT')
    const removed = await target()
    expect((await admin(() => actions.restorePaste(removed))).data).toBeTruthy()
    expect(
      (
        await owner(() =>
          deletePasteAction({
            id: pasteId,
            removedAt: row.adminRemovedAt!.toISOString()
          })
        )
      ).serverError?.code
    ).toBe('NOT_FOUND')
    expect(await unread()).toBe(1)
    const comment = (version: number) => ({
      ...evidence(),
      targetId: rootId,
      pasteId,
      expectedVersion: version
    })
    Object.assign(env, { COMMENTS_PROVIDER: 'none' })
    expect(
      (await admin(() => actions.hideComment(comment(1)))).serverError?.code
    ).toBe('FORBIDDEN')
    Object.assign(env, { COMMENTS_PROVIDER: 'builtin' })
    expect(
      (await admin(() => actions.hideComment(comment(1)))).data
    ).toBeTruthy()
    expect(await unread()).toBe(0)
    expect(
      (await admin(() => actions.unhideComment(comment(1)))).serverError?.code
    ).toBe('CONFLICT')
    await db.comment.update({
      where: { id: root },
      data: {
        lineStart: 1,
        lineEnd: 1,
        targetRevision: 1,
        targetFilename: 'main.ts',
        anchorSnippet: 'redacted',
        mentions: [userId]
      }
    })
    await db.notification.create({
      data: {
        recipientId,
        actorId: userId,
        pasteId,
        commentId: root,
        type: 'COMMENT_ON_PASTE'
      }
    })
    expect(
      (
        await admin(() =>
          actions.deleteComment({ ...comment(2), confirmErase: true })
        )
      ).data
    ).toBeTruthy()
    expect(await db.comment.findUnique({ where: { id: root } })).toMatchObject({
      deletedAt: expect.any(Date),
      hiddenAt: expect.any(Date),
      anchorSnippet: null,
      mentions: [],
      content: '',
      version: 3
    })
    expect(await db.notification.count({ where: { commentId: root } })).toBe(0)
    expect(await unread()).toBe(0)
    expect(
      (await admin(() => actions.unhideComment(comment(3)))).data
    ).toBeTruthy()
    expect(await unread()).toBe(1)

    const current = await target()
    expect((await admin(() => actions.removePaste(current))).data).toBeTruthy()
    const waiver = (await owner(myRemovedPastes)).items[0]
    expect(waiver.id).toBe(pasteId)
    expect(
      (await admin(() => deletePasteAction(waiver))).serverError?.code
    ).toBe('NOT_FOUND')
    expect((await owner(() => deletePasteAction(waiver))).data).toBeTruthy()
    expect((await paste()).adminRemovedAt).toBeNull()
    const author = await target()
    expect(
      (await admin(() => actions.restorePaste(author))).serverError?.code
    ).toBe('CONFLICT')
    const now = new Date()
    await db.paste.update({
      where: { id: pasteId },
      data: { deletedAt: now, adminRemovedAt: now, expiredAt: now }
    })
    const expired = await target()
    expect(
      (await admin(() => actions.restorePaste(expired))).serverError?.code
    ).toBe('CONFLICT')

    const text = { title: reason, content: 'private draft', pinned: true }
    const create = {
      ...evidence(),
      ...text,
      targetId: null,
      expectedUpdatedAt: null
    }
    const saved = await admin(() => actions.saveAnnouncement(create))
    const id = saved.data!.id
    expect(
      (await admin(() => actions.saveAnnouncement(create))).serverError?.code
    ).toBe('CONFLICT')
    const notice = async () => ({
      ...evidence(),
      targetId: id,
      expectedUpdatedAt: (
        await db.announcement.findUniqueOrThrow({ where: { id: BigInt(id) } })
      ).updatedAt.toISOString()
    })
    const draft = await notice()
    const future = new Date(Date.now() + 600000).toISOString()
    expect(
      (
        await admin(() =>
          actions.publishAnnouncement({
            ...draft,
            ...text,
            startsAt: future,
            endsAt: future
          })
        )
      ).serverError?.code
    ).toBe('VALIDATION_FAILED')
    expect(
      (
        await admin(() =>
          actions.publishAnnouncement({
            ...draft,
            ...text,
            startsAt: future,
            endsAt: null
          })
        )
      ).data
    ).toBeTruthy()
    expect(await getLiveAnnouncement()).toBeNull()
    const scheduled = await notice()
    expect(
      (
        await admin(() =>
          actions.publishAnnouncement({
            ...scheduled,
            ...text,
            startsAt: null,
            endsAt: future
          })
        )
      ).data
    ).toBeTruthy()
    expect((await getLiveAnnouncement())?.title).toBe(reason)
    const published = await notice()
    expect(
      (await admin(() => actions.stopAnnouncement(published))).data
    ).toBeTruthy()
    expect(await getLiveAnnouncement()).toBeNull()
    const stopped = await notice()
    expect(
      (await admin(() => actions.deleteAnnouncement(stopped))).data
    ).toBeTruthy()
    expect(
      (await db.announcement.findUniqueOrThrow({ where: { id: BigInt(id) } }))
        .deletedAt
    ).toBeTruthy()
    const logs = await db.adminAuditLog.findMany({
      where: { reason },
      select: { beforeState: true, afterState: true }
    })
    expect(logs).toHaveLength(11)
    expect(JSON.stringify(logs)).not.toContain('private draft')
  } finally {
    Object.assign(env, { ADMIN_WRITES_ENABLED: 'true' })
    Object.assign(env, { COMMENTS_PROVIDER: 'builtin' })
    await db.announcement.deleteMany({ where: { title: reason } })
    await db.adminAuditLog.deleteMany({ where: { reason } })
  }
}
