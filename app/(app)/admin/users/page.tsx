import { Role } from '@/enums/user'
import { listAdminUsers } from '@/libs/dal/admin/users'
import { adminMetadata } from '@/libs/metadata'
import { guardAdminPage } from '../_components/guard'
import { presentation, Records, type ListProps } from '../_components/ui'

export const generateMetadata = () => adminMetadata('users')

export default async function Users({ searchParams }: ListProps) {
  await guardAdminPage()
  const page = await listAdminUsers(await searchParams)
  const { date, status } = await presentation()
  return (
    <Records
      section="users"
      page={page}
      columns={['user', 'role', 'state', 'created']}
      rows={page.items.map((u) => [
        u.id,
        status(
          u.role === Role.Admin
            ? 'admin'
            : u.role === Role.User
              ? 'normal'
              : 'unknown'
        ),
        status(u.deletedAt ? 'deleted' : u.isSuspend ? 'suspended' : 'active'),
        date(u.createdAt)
      ])}
    />
  )
}
