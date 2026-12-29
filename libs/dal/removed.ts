import 'server-only'
import { requireActiveSession } from '@/libs/dal/admin/auth'
import client, { pasteTable } from '@/libs/prisma/client'

// Separate from public/visible snippet queries. Do not expose titles or bodies.
export async function myRemovedPastes(after?: string) {
  const { user } = await requireActiveSession()
  const cursor =
    typeof after === 'string' && /^[\w-]{1,128}$/.test(after) ? after : ''
  const rows = await client.$queryRaw<{ id: string; removed: Date }[]>`
 SELECT id, admin_removed_at AS removed FROM ${pasteTable()}
 WHERE user_id=${user.id} AND admin_removed_at IS NOT NULL
 AND deleted_at=admin_removed_at AND id>${cursor} ORDER BY id ASC LIMIT 26`
  return {
    items: rows
      .slice(0, 25)
      .map((r) => ({ id: r.id, removedAt: r.removed.toISOString() })),
    next: rows.length > 25 ? rows[24].id : null,
    hasCursor: !!cursor
  }
}
