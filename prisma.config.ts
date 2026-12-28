import 'dotenv/config'
import { defineConfig } from 'prisma/config'

const adapter = process.env.DB_ADAPTER?.trim() || 'postgresql'

export default defineConfig({
  schema: `prisma/${adapter}/schema.prisma`,
  migrations: {
    path: `prisma/${adapter}/migrations`
  },
  datasource: {
    url: process.env.PG_DIRECT_URL ?? process.env.PG_URL ?? ''
  }
})
