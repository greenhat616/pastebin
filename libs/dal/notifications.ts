import 'server-only'
import { cache } from 'react'
import client from '@/libs/prisma/client'
import {
  visibleCommentWhere,
  visiblePasteWhere
} from '@/libs/prisma/visibility'
import { publicName } from '@/libs/comments/shared'
import type { NotificationType } from '@/generated/prisma/client'

export function visibleNotifications(recipientId: string) {
  return {
    recipientId,
    paste: visiblePasteWhere(),
    comment: visibleCommentWhere()
  }
}

export const getUnreadNotificationCount = cache((recipientId: string) => {
  return client.notification.count({
    where: { ...visibleNotifications(recipientId), readAt: null }
  })
})

export async function listUserNotifications(
  recipientId: string,
  filter: NotificationType | 'all' | 'unread',
  page = 1,
  size = 20
) {
  const rows = await client.notification.findMany({
    where: {
      ...visibleNotifications(recipientId),
      ...(filter === 'all'
        ? {}
        : filter === 'unread'
          ? { readAt: null }
          : { type: filter })
    },
    select: {
      id: true,
      type: true,
      pasteId: true,
      commentId: true,
      readAt: true,
      createdAt: true,
      targetFilename: true,
      comment: {
        select: {
          lineStart: true,
          lineEnd: true,
          targetRevision: true,
          parentId: true,
          resolvedAt: true
        }
      },
      excerpt: true,
      actor: { select: { name: true, id: true, avatar: true } },
      paste: { select: { title: true } }
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: size + 1,
    skip: (page - 1) * size
  })
  return {
    more: rows.length > size,
    items: rows
      .slice(0, size)
      .map(
        ({ actor, paste, commentId, comment, readAt, createdAt, ...row }) => ({
          comment: {
            lineStart: comment.lineStart,
            lineEnd: comment.lineEnd,
            targetRevision: comment.targetRevision
          },
          unresolved:
            comment.parentId === null &&
            !!comment.lineStart &&
            !comment.resolvedAt,
          ...row,
          name: publicName(actor),
          avatar: actor.avatar,
          title: paste.title,
          commentId: commentId.toString(),
          read: !!readAt,
          createdAt: createdAt.toISOString()
        })
      )
  }
}
export type Inbox = Awaited<ReturnType<typeof listUserNotifications>>
