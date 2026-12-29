import client from '@/libs/prisma/client'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import 'server-only'

const INSTALLED_TTL_MS = 60_000
let installedUntil = 0

export function resetInstallationCache() {
  installedUntil = 0
}

// Suspension or demotion must never reopen setup.
// This controls navigation, not the role assigned by the INSERT trigger.
export async function needsSetup() {
  // Never bake a snapshot of the installation into prerendered pages.
  await connection()
  const now = Date.now()
  if (now < installedUntil) return false

  const user = await client.user.findFirst({
    where: { deletedAt: null },
    select: { id: true }
  })
  // A new installation must notice the first successful signup immediately.
  // Cache only the presence of a user, locally in this Node instance.
  if (!user) return true
  installedUntil = now + INSTALLED_TTL_MS
  return false
}

export async function redirectIfSetupRequired() {
  if (await needsSetup()) redirect('/auth/signup')
}
