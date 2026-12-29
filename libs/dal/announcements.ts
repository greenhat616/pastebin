import 'server-only'
import { io } from 'next/cache'
import client from '@/libs/prisma/client'

export function liveAnnouncementWhere(now: Date) {
  return {
    deletedAt: null,
    startsAt: { lte: now },
    OR: [{ endsAt: null }, { endsAt: { gt: now } }]
  }
}

export async function getLiveAnnouncement() {
  await io()
  return client.announcement.findFirst({
    where: liveAnnouncementWhere(new Date()),
    orderBy: [{ pinned: 'desc' }, { startsAt: 'desc' }, { id: 'desc' }],
    select: { title: true, content: true }
  })
}
