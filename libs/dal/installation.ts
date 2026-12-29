import client from '@/libs/prisma/client'

// Suspension or demotion must never reopen setup.
// This controls navigation, not the role assigned by the INSERT trigger.
export async function needsSetup() {
  const user = await client.user.findFirst({
    where: { deletedAt: null },
    select: { id: true }
  })
  return !user
}
