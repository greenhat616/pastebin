import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient
}

/**
 * Base PrismaClient singleton.
 * Soft-delete & expiration visibility filtering is enforced explicitly via
 * `visiblePasteWhere()` on user-facing queries so physical cleanup jobs
 * (e.g. `/api/task`) can still perform real `deleteMany()` operations.
 */
const client = globalForPrisma.prisma ?? new PrismaClient()

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = client
}

export default client
