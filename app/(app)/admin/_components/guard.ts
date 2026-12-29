import 'server-only'
import { ActionError } from '@/libs/action-error'
import { requireConsoleAdmin } from '@/libs/dal/admin/console'
import { notFound, redirect } from 'next/navigation'

export async function guardAdminPage() {
  try {
    await requireConsoleAdmin()
  } catch (error) {
    if (!(error instanceof ActionError)) throw error
    if (error.code === 'UNAUTHORIZED')
      redirect('/auth/signin?callbackUrl=/admin')
    notFound()
  }
}
