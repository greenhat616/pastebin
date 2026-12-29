'use server'

import { requireActiveSession } from '@/libs/dal/admin/auth'
import { withActiveWriter } from '@/libs/dal/write-session'
import { appTable } from '@/libs/prisma/client'
import { weatherConfig } from '@/libs/weather/config'
import { preference } from '@/libs/weather/preferences'
import { revalidatePath } from 'next/cache'

export async function saveWeather(value: unknown) {
  if (!weatherConfig()) return false
  const input = preference(value)
  if (
    !input ||
    (input.cityId !== null &&
      !(await import('@/libs/weather/cities')).cityById(input.cityId))
  )
    return false
  const { session, user } = await requireActiveSession()
  await withActiveWriter(
    session,
    (tx) => tx.$executeRaw`
  UPDATE ${appTable('users')}
  SET extra_fields=jsonb_set(
   CASE WHEN jsonb_typeof(extra_fields)='object' THEN extra_fields ELSE '{}'::jsonb END,
   '{weather}', ${JSON.stringify(input)}::jsonb
  ), updated_at=now() AT TIME ZONE 'UTC'
  WHERE id=${user.id}
 `,
    true
  )
  revalidatePath('/dashboard', 'layout')
  return true
}
