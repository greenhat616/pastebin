import { PasteType } from '@/enums/paste'
import { listAdminPastes } from '@/libs/dal/admin/pastes'
import { adminMetadata } from '@/libs/metadata'
import { guardAdminPage } from '../_components/guard'
import { presentation, Records, type ListProps } from '../_components/ui'

export const generateMetadata = () => adminMetadata('pastes')

export default async function Pastes({ searchParams }: ListProps) {
  await guardAdminPage()
  const page = await listAdminPastes(await searchParams)
  const { date, status, t } = await presentation()
  return (
    <Records
      section="pastes"
      page={page}
      columns={['paste', 'format', 'user', 'state', 'expires', 'created']}
      rows={page.items.map((p) => [
        p.id,
        (p.type === PasteType.Gist ? 'Gist' : t('columns.snippet')) +
          ' · v' +
          p.currentVersion,
        p.userId ?? t('columns.anonymous'),
        <div key={p.id} className="flex flex-wrap gap-1">
          {p.deletedAt && status(p.adminRemovedAt ? 'removed' : 'deleted')}
          {p.expiredAt && p.expiredAt <= page.asOf
            ? status('expired')
            : !p.deletedAt && status('active')}
        </div>,
        date(p.expiredAt),
        date(p.createdAt)
      ])}
    />
  )
}
