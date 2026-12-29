import 'server-only'
import client from '@/libs/prisma/client'
import { visiblePasteWhere } from '@/libs/prisma/visibility'
import { requireConsoleAdmin } from './console'
import { listRequest, type Search } from './pagination'

export async function listAdminPastes(params: Search) {
  await requireConsoleAdmin()
  const req = listRequest(
    'pastes',
    ['all', 'active', 'removed', 'deleted', 'expired'],
    params
  )
  const where = {
    all: {},
    active: visiblePasteWhere(req.asOf),
    removed: { adminRemovedAt: { not: null } },
    deleted: { deletedAt: { not: null }, adminRemovedAt: null },
    expired: { expiredAt: { lte: req.asOf } }
  }
  return req.page(
    await client.paste.findMany({
      ...req.query,
      where: { AND: [where[req.filter], req.boundary(String)] },
      select: {
        id: true,
        type: true,
        currentVersion: true,
        updatedAt: true,
        userId: true,
        adminRemovedAt: true,
        expiredAt: true,
        deletedAt: true,
        createdAt: true
      }
    })
  )
}
