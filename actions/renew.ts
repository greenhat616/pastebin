'use server'

import { withActiveWriter } from '@/libs/dal/write-session'
import { invalidatePasteCache } from '@/libs/dal/paste'
import { pasteTable } from '@/libs/prisma/client'
import { ActionError, authActionClient } from '@/libs/safe-action'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'

export const renewPasteAction = authActionClient
  .metadata({ actionName: 'renewPaste' })
  .inputSchema(
    z.strictObject({
      id: z.string().min(1).max(128),
      expires: z.iso.datetime(),
      period: z.enum(['7', '30', 'forever'])
    })
  )
  .outputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput, ctx }) => {
    const { id, expires, period } = parsedInput
    const days = period === 'forever' ? null : Number(period)
    // Compare and extend the stored expiry atomically. A stale tab cannot
    // double-extend, resurrect a removed paste or change a permanent paste.
    const changed = await withActiveWriter(
      ctx.session,
      (tx) => tx.$executeRaw`
      UPDATE ${pasteTable()}
      SET expired_at = expired_at + ${days}::integer * interval '1 day',
          updated_at = clock_timestamp() AT TIME ZONE 'UTC'
      WHERE id = ${id} AND user_id = ${ctx.user.id}
        AND deleted_at IS NULL AND admin_removed_at IS NULL
        AND expired_at = (${expires}::timestamptz AT TIME ZONE 'UTC')
        AND expired_at > (clock_timestamp() AT TIME ZONE 'UTC')
    `
    )
    if (!changed) throw new ActionError('NOT_FOUND', 'errors.not_found')
    invalidatePasteCache(id)
    revalidatePath('/dashboard')
    revalidatePath('/dashboard/snippets')
    revalidatePath('/v/' + id)
    revalidatePath('/admin/pastes')
    return { id }
  })
