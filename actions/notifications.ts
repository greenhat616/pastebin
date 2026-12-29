'use server'
import {
  listUserNotifications,
  visibleNotifications,
  getUnreadNotificationCount
} from '@/libs/dal/notifications'
import { withActiveWriter, type WriterSession } from '@/libs/dal/write-session'
import { authActionClient } from '@/libs/safe-action'
import { z } from 'zod'

export const recentNotificationsAction = authActionClient
  .metadata({ actionName: 'recentNotifications' })
  .inputSchema(z.enum(['all', 'unread']))
  .action(async ({ parsedInput, ctx }) => {
    const [inbox, count] = await Promise.all([
      listUserNotifications(ctx.user.id, parsedInput, 1, 6),
      getUnreadNotificationCount(ctx.user.id)
    ])
    return { ...inbox, count }
  })

const single = z.object({ id: z.string().min(1).max(128) })
function mark(read: boolean) {
  return async ({
    parsedInput,
    ctx
  }: {
    parsedInput: { id: string }
    ctx: { user: { id: string }; session: WriterSession }
  }) => {
    return withActiveWriter(ctx.session, (tx) =>
      tx.notification.updateMany({
        where: {
          ...visibleNotifications(ctx.user.id),
          id: parsedInput.id,
          ...(read ? { readAt: null } : {})
        },
        data: { readAt: read ? new Date() : null }
      })
    )
  }
}
export const markNotificationReadAction = authActionClient
  .metadata({ actionName: 'markNotificationRead' })
  .inputSchema(single)
  .action(mark(true))
export const markNotificationUnreadAction = authActionClient
  .metadata({ actionName: 'markNotificationUnread' })
  .inputSchema(single)
  .action(mark(false))
export const markAllNotificationsReadAction = authActionClient
  .metadata({ actionName: 'markAllNotificationsRead' })
  .action(async ({ ctx }) => {
    return withActiveWriter(ctx.session, (tx) =>
      tx.notification.updateMany({
        where: { ...visibleNotifications(ctx.user.id), readAt: null },
        data: { readAt: new Date() }
      })
    )
  })
