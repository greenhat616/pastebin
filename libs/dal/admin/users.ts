import 'server-only'
import { Role } from '@/enums/user'
import client from '@/libs/prisma/client'
import { requireConsoleAdmin } from './console'
import { listRequest, type Search } from './pagination'

export async function listAdminUsers(params: Search) {
  await requireConsoleAdmin()
  const req = listRequest(
    'users',
    ['all', 'admin', 'suspended', 'deleted'],
    params
  )
  const where = {
    all: {},
    admin: { role: Role.Admin, isSuspend: false, deletedAt: null },
    suspended: { isSuspend: true, deletedAt: null },
    deleted: { deletedAt: { not: null } }
  }
  return req.page(
    await client.user.findMany({
      ...req.query,
      where: { ...where[req.filter], ...req.boundary(String) },
      select: {
        id: true,
        role: true,
        isSuspend: true,
        deletedAt: true,
        createdAt: true
      }
    })
  )
}
