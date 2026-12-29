import 'server-only'
import { z } from 'zod'
const resultSchema = z.object({
  status: z.enum(['finish', 'partial', 'busy', 'failed', 'running', 'unknown']),
  deleted: z.number().int().nonnegative(),
  batches: z.number().int().nonnegative(),
  code: z.enum(['LIMIT', 'TIMEOUT', 'LOCKED', 'BUSY', 'AUTH', 'DB']).nullable(),
  pending: z.boolean()
})
export type Result = z.infer<typeof resultSchema>
export const empty: Result = {
  status: 'running',
  deleted: 0,
  batches: 0,
  code: null,
  pending: false
}
export const taskKey = { targetType: 'task', targetId: 'cleanup' }
export function readCleanup(row: {
  action: string
  createdAt: Date
  afterState: unknown
}) {
  if (row.action === 'cleanup.start')
    return {
      ...empty,
      status:
        Date.now() - +row.createdAt > 60000
          ? ('unknown' as const)
          : ('running' as const)
    }
  const parsed = resultSchema.safeParse(row.afterState)
  return parsed.success ? parsed.data : { ...empty, status: 'unknown' as const }
}
