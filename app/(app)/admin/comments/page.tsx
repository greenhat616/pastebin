import { isPasteVisible } from '@/libs/prisma/visibility'
import { listAdminComments } from '@/libs/dal/admin/comments'
import { adminMetadata } from '@/libs/metadata'
import { guardAdminPage } from '../_components/guard'
import { presentation, Records, type ListProps } from '../_components/ui'

export const generateMetadata = () => adminMetadata('comments')

export default async function Comments({ searchParams }: ListProps) {
  await guardAdminPage()
  const page = await listAdminComments(await searchParams)
  const { date, status } = await presentation()
  return (
    <Records
      section="comments"
      page={page}
      columns={['comment', 'paste', 'user', 'state', 'created']}
      rows={page.items.map((c) => [
        '#' + c.id,
        c.pasteId + (c.lineStart ? ' · L' + c.lineStart : ''),
        c.userId,
        <div key={String(c.id)} className="flex flex-wrap gap-1">
          {c.deletedAt && status('deleted')}
          {c.hiddenAt
            ? status('hidden')
            : c.parent?.hiddenAt
              ? status('thread')
              : !c.deletedAt &&
                status(
                  isPasteVisible(c.paste, page.asOf) ? 'active' : 'unavailable'
                )}
        </div>,
        date(c.createdAt)
      ])}
    />
  )
}
