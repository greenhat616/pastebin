import type {
  Comment,
  NotificationType,
  Prisma
} from '@/generated/prisma/client'

export function recipients(
  actor: string,
  author: string | null,
  mentions: string[],
  reply: string | null
) {
  const targets = new Map<string, NotificationType>()
  if (author) targets.set(author, 'COMMENT_ON_PASTE')
  for (const id of mentions) targets.set(id, 'MENTION_IN_COMMENT')
  if (reply) targets.set(reply, 'REPLY_TO_COMMENT')
  targets.delete(actor)
  return targets
}

export async function reconcile(
  tx: Prisma.TransactionClient,
  comment: Comment,
  author: string | null,
  excerpt: string
) {
  const {
    id: commentId,
    pasteId,
    userId: actorId,
    replyToUserId,
    mentions,
    targetFileId,
    targetFilename
  } = comment
  const targets = recipients(actorId, author, mentions, replyToUserId)
  await tx.notification.deleteMany({
    where: { commentId, pasteId, recipientId: { notIn: [...targets.keys()] } }
  })
  for (const [recipientId, type] of targets) {
    await tx.notification.upsert({
      where: { commentId_recipientId: { commentId, recipientId } },
      create: {
        commentId,
        pasteId,
        actorId,
        recipientId,
        type,
        targetFileId,
        targetFilename,
        excerpt
      },
      update: { type, excerpt }
    })
  }
}
