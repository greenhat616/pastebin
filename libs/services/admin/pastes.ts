import 'server-only'
import { appTable } from '@/libs/prisma/client'
import { isPasteVisible } from '@/libs/prisma/visibility'
import type { z } from 'zod'
import { govern, stale, type targetSchema } from './governance'

export function moderatePaste(
  input: z.infer<typeof targetSchema>,
  restore: boolean
) {
  return govern('pastes', input, async (tx) => {
    const id = input.targetId
    await tx.$queryRaw`SELECT id FROM ${appTable('pastes')} WHERE id=${id} FOR UPDATE`
    const row = await tx.paste.findUnique({
      where: { id },
      select: {
        deletedAt: true,
        adminRemovedAt: true,
        expiredAt: true,
        currentVersion: true,
        updatedAt: true
      }
    })
    if (!row || +row.updatedAt !== Date.parse(input.expectedUpdatedAt)) stale()
    const now = new Date()
    if (restore) {
      if (
        !row.adminRemovedAt ||
        !row.deletedAt ||
        +row.adminRemovedAt !== +row.deletedAt ||
        (row.expiredAt && row.expiredAt <= now)
      )
        stale()
    } else if (row.adminRemovedAt || !isPasteVisible(row, now)) stale()
    const stamp = restore ? null : now
    await tx.paste.update({
      where: { id },
      data: {
        deletedAt: stamp,
        adminRemovedAt: stamp,
        updatedAt: new Date(Math.max(+now, +row.updatedAt + 1))
      },
      select: { id: true }
    })
    return {
      action: restore ? 'paste.restore' : 'paste.remove',
      targetId: id,
      pasteId: id,
      before: { removed: restore, version: row.currentVersion },
      after: { removed: !restore, version: row.currentVersion }
    }
  })
}
