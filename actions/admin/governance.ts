'use server'
import { adminActionClient, authActionClient } from '@/libs/safe-action'
import { getAdminDetail, detailSchema } from '@/libs/dal/admin/detail'
import { accessFields, changeUserAccess } from '@/libs/services/admin/audit'
import { targetSchema } from '@/libs/services/admin/governance'
import { moderatePaste } from '@/libs/services/admin/pastes'
import { commentSchema, moderateComment } from '@/libs/services/admin/comments'
import {
  noticeSchema,
  noticeTarget,
  publishSchema,
  changeNotice
} from '@/libs/services/admin/announcements'
import { z } from 'zod'
import { Role } from '@/enums/user'

export const inspectRecord = authActionClient
  .metadata({ actionName: 'inspectRecord' })
  .inputSchema(detailSchema)
  .action(({ parsedInput }) => getAdminDetail(parsedInput))

export const setUserRole = adminActionClient
  .metadata({ actionName: 'setUserRole' })
  .inputSchema(
    z.strictObject({
      ...accessFields,
      role: z.union([z.literal(Role.User), z.literal(Role.Admin)])
    })
  )
  .action(async ({ parsedInput }) => {
    const { pending } = await changeUserAccess({
      ...parsedInput,
      action: 'user.role'
    })
    return { pending }
  })
export const setSuspended = adminActionClient
  .metadata({ actionName: 'setSuspended' })
  .inputSchema(z.strictObject({ ...accessFields, isSuspend: z.boolean() }))
  .action(async ({ parsedInput }) => {
    const { pending } = await changeUserAccess({
      ...parsedInput,
      action: 'user.suspend'
    })
    return { pending }
  })
export const removePaste = adminActionClient
  .metadata({ actionName: 'removePaste' })
  .inputSchema(targetSchema)
  .action(({ parsedInput }) => moderatePaste(parsedInput, false))

export const restorePaste = adminActionClient
  .metadata({ actionName: 'restorePaste' })
  .inputSchema(targetSchema)
  .action(({ parsedInput }) => moderatePaste(parsedInput, true))

export const hideComment = adminActionClient
  .metadata({ actionName: 'hideComment' })
  .inputSchema(commentSchema)
  .action(({ parsedInput }) => moderateComment(parsedInput, 'comment.hide'))

export const unhideComment = adminActionClient
  .metadata({ actionName: 'unhideComment' })
  .inputSchema(commentSchema)
  .action(({ parsedInput }) => moderateComment(parsedInput, 'comment.unhide'))

export const deleteComment = adminActionClient
  .metadata({ actionName: 'deleteComment' })
  .inputSchema(commentSchema.extend({ confirmErase: z.literal(true) }))
  .action(({ parsedInput }) => moderateComment(parsedInput, 'comment.delete'))

export const saveAnnouncement = adminActionClient
  .metadata({ actionName: 'saveAnnouncement' })
  .inputSchema(noticeSchema)
  .action(({ parsedInput }) =>
    changeNotice({ action: 'announcement.save', input: parsedInput })
  )

export const publishAnnouncement = adminActionClient
  .metadata({ actionName: 'publishAnnouncement' })
  .inputSchema(publishSchema)
  .action(({ parsedInput }) =>
    changeNotice({ action: 'announcement.publish', input: parsedInput })
  )

export const stopAnnouncement = adminActionClient
  .metadata({ actionName: 'stopAnnouncement' })
  .inputSchema(noticeTarget)
  .action(({ parsedInput }) =>
    changeNotice({ action: 'announcement.stop', input: parsedInput })
  )

export const deleteAnnouncement = adminActionClient
  .metadata({ actionName: 'deleteAnnouncement' })
  .inputSchema(noticeTarget)
  .action(({ parsedInput }) =>
    changeNotice({ action: 'announcement.delete', input: parsedInput })
  )
