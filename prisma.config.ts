import 'dotenv/config'
import { defineConfig } from 'prisma/config'

const adapter = process.env.DB_ADAPTER?.trim() || 'postgresql'

// SQL migrations cannot read process.env. Pass only the capability bit to
// the migration connection, never credentials or the sender address.
function migrationUrl() {
  const url = process.env.PG_DIRECT_URL ?? process.env.PG_URL ?? ''
  if (
    !url ||
    adapter !== 'postgresql' ||
    !process.argv.includes('migrate') ||
    !process.env.RESEND_API_KEY?.trim() ||
    !process.env.EMAIL_FROM?.trim()
  )
    return url
  const parsed = new URL(url)
  const options = parsed.searchParams.get('options')
  parsed.searchParams.set(
    'options',
    [options, '-c pesto.resend_configured=on'].filter(Boolean).join(' ')
  )
  return parsed.toString()
}

export default defineConfig({
  schema: `prisma/${adapter}/schema.prisma`,
  migrations: {
    path: `prisma/${adapter}/migrations`
  },
  datasource: {
    url: migrationUrl()
  }
})
