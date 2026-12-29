import 'server-only'
import client from '@/libs/prisma/client'
import { liveAnnouncementWhere } from '@/libs/dal/announcements'
import { requireConsoleAdmin } from './console'
import { listRequest, type Search } from './pagination'

export async function listAdminAnnouncements(params: Search) {
  await requireConsoleAdmin()
  const req = listRequest(
    'announcements',
    ['all', 'live', 'draft', 'scheduled', 'stopped', 'ended', 'deleted'],
    params
  )
  const where = {
    all: {},
    live: liveAnnouncementWhere(req.asOf),
    draft: { deletedAt: null, startsAt: null, endsAt: null },
    stopped: { deletedAt: null, startsAt: null, endsAt: { not: null } },
    scheduled: { deletedAt: null, startsAt: { gt: req.asOf } },
    ended: {
      deletedAt: null,
      startsAt: { not: null },
      endsAt: { lte: req.asOf }
    },
    deleted: { deletedAt: { not: null } }
  }
  return req.page(
    await client.announcement.findMany({
      ...req.query,
      where: { AND: [where[req.filter], req.boundary(BigInt)] },
      select: {
        id: true,
        title: true,
        pinned: true,
        startsAt: true,
        endsAt: true,
        deletedAt: true,
        createdAt: true
      }
    })
  )
}
