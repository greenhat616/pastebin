import { needsSetup } from '@/libs/dal/installation'
import { connection } from 'next/server'

// The proxy excludes /api. Keep the DB query in Node and expose only the
// same boolean a visitor can observe from the first-run redirect.
export async function GET() {
  await connection()
  return Response.json(await needsSetup(), {
    headers: { 'Cache-Control': 'private, no-store' }
  })
}
