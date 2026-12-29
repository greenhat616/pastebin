import 'server-only'
import client from '@/libs/prisma/client'
import {
  visibleCommentWhere,
  visiblePasteWhere
} from '@/libs/prisma/visibility'
import { requireConsoleAdmin } from './console'
import { listRequest, type Search } from './pagination'

export async function listAdminComments(params: Search) {
  await requireConsoleAdmin()
  const req = listRequest(
    'comments',
    ['all', 'active', 'hidden', 'deleted'],
    params
  )
  const where = {
    all: {},
    active: { ...visibleCommentWhere(), paste: visiblePasteWhere(req.asOf) },
    hidden: {
      OR: [{ hiddenAt: { not: null } }, { parent: { hiddenAt: { not: null } } }]
    },
    deleted: { deletedAt: { not: null } }
  }
  return req.page(
    await client.comment.findMany({
      ...req.query,
      where: { AND: [where[req.filter], req.boundary(BigInt)] },
      select: {
        id: true,
        pasteId: true,
        userId: true,
        lineStart: true,
        hiddenAt: true,
        deletedAt: true,
        createdAt: true,
        parent: { select: { hiddenAt: true } },
        paste: { select: { deletedAt: true, expiredAt: true } }
      }
    })
  )
}
