import { PrismaClient } from '@/generated/prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { Pool } from 'pg'

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient
}

function createPrismaClient() {
  const connectionString =
    process.env.PG_URL ?? 'postgresql://localhost:5432/pastebin'
  const pool = new Pool({
    connectionString,
    max: Number(process.env.PG_POOL_MAX ?? 10)
  })
  const adapter = new PrismaPg(pool)
  return new PrismaClient({ adapter })
}

/**
 * Base PrismaClient singleton (Prisma 7 + @prisma/adapter-pg).
 * Soft-delete & expiration visibility filtering is enforced explicitly via
 * `visiblePasteWhere()` on user-facing queries so physical cleanup jobs
 * (e.g. `/api/task`) can still perform real `deleteMany()` operations.
 */
const client = globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = client
}

export default client
