import 'server-only'
import type { Prisma } from '@/generated/prisma/client'
import {
  visibleCommentWhere,
  visiblePasteWhere
} from '@/libs/prisma/visibility'
import { publicName, mentionToken } from './shared'
import { ActionError } from '@/libs/safe-action'
import { analyzeComment } from './markdown'

export function participants(
  pasteId: string,
  author: string | null
): Prisma.UserWhereInput {
  return {
    deletedAt: null,
    isSuspend: false,
    OR: [
      ...(author ? [{ id: author }] : []),
      {
        comments: {
          some: {
            pasteId,
            ...visibleCommentWhere(),
            paste: visiblePasteWhere()
          }
        }
      }
    ]
  }
}

export async function analyzeForWrite(
  tx: Prisma.TransactionClient,
  input: { pasteId: string; content: string; mentionedUserIds: string[] },
  author: string | null
) {
  const { tokens, excerpt } = analyzeComment(input.content)
  const users =
    tokens.size && input.mentionedUserIds.length
      ? await tx.user.findMany({
          where: {
            ...participants(input.pasteId, author),
            id: { in: input.mentionedUserIds }
          },
          select: { id: true, name: true }
        })
      : []
  const mentions = users
    .filter((u) => tokens.has(mentionToken(publicName(u), u.id)))
    .map((u) => u.id)
  return { mentions, excerpt }
}

// Per-instance sliding window. Bound memory even when addresses churn.
const windows = new Map<string, number[]>()
export function limitCandidates(userId: string, ip: string, now = Date.now()) {
  for (const key of ['user:' + userId, 'ip:' + ip]) {
    if (key === 'ip:') continue
    const hits = (windows.get(key) ?? []).filter((t) => now - t < 60000)
    if (hits.length >= 30)
      throw new ActionError('OPERATION_FAILED', 'comments.rate_limit')
    if (windows.size >= 10000) windows.delete(windows.keys().next().value!)
    windows.set(key, [...hits, now])
  }
}
