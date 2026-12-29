import type { Prisma } from '@/generated/prisma/client'

// Replies point directly to the root. An author-erased root leaves its
// replies intact, while a moderator-hidden root hides the whole thread.
export function visibleCommentWhere() {
  return {
    deletedAt: null,
    hiddenAt: null,
    OR: [{ parentId: null }, { parent: { hiddenAt: null } }]
  } satisfies Prisma.CommentWhereInput
}

/**
 * Unified visibility filter for user-facing Paste queries.
 * Excludes soft-deleted pastes (`deletedAt != null`) and pastes whose
 * `expiredAt` is at or before `now` (`expiredAt <= now`).
 *
 * Intentionally NOT applied to background physical cleanup (`/api/task`),
 * which must physically purge expired pastes regardless of soft-delete state.
 */
export function visiblePasteWhere(
  now: Date = new Date()
): Prisma.PasteWhereInput {
  return {
    deletedAt: null,
    OR: [{ expiredAt: null }, { expiredAt: { gt: now } }]
  }
}

export function isPasteVisible(
  paste: { deletedAt: Date | null; expiredAt: Date | null } | null | undefined,
  now: Date = new Date()
): boolean {
  if (!paste) return false
  if (paste.deletedAt !== null) return false
  if (paste.expiredAt !== null && paste.expiredAt.getTime() <= now.getTime()) {
    return false
  }
  return true
}
