import { listAdminAnnouncements } from '@/libs/dal/admin/announcements'
import { adminMetadata } from '@/libs/metadata'
import { guardAdminPage } from '../_components/guard'
import { presentation, Records, type ListProps } from '../_components/ui'

export const generateMetadata = () => adminMetadata('announcements')

export default async function Announcements({ searchParams }: ListProps) {
  await guardAdminPage()
  const page = await listAdminAnnouncements(await searchParams)
  const { date, status } = await presentation()
  return (
    <Records
      section="announcements"
      page={page}
      columns={['title', 'state', 'start', 'end', 'created']}
      rows={page.items.map((a) => [
        <div key={String(a.id)} className="whitespace-normal xl:w-72">
          {a.title}
        </div>,
        <div key={String(a.id)} className="flex flex-wrap gap-1">
          {status(
            a.deletedAt
              ? 'deleted'
              : !a.startsAt
                ? a.endsAt
                  ? 'stopped'
                  : 'draft'
                : a.startsAt > page.asOf
                  ? 'scheduled'
                  : a.endsAt && a.endsAt <= page.asOf
                    ? 'ended'
                    : 'live'
          )}
          {a.pinned && status('pinned')}
        </div>,
        date(a.startsAt),
        date(a.endsAt),
        date(a.createdAt)
      ])}
    />
  )
}
