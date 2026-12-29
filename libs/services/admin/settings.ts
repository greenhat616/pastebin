import 'server-only'
import { z } from 'zod'
import { displaySchema, settingRows } from '@/libs/settings/schema'
import { evidence, govern, stale } from './governance'

export const displayCommand = z.strictObject({
  ...evidence,
  expectedVersion: z.int().positive(),
  display: displaySchema
})

export async function saveDisplay(input: z.infer<typeof displayCommand>) {
  const command = displayCommand.parse(input)
  return govern('settings', command, async (tx, actorId) => {
    const where = {
      key: 'display',
      version: command.expectedVersion,
      schemaVersion: 1
    }
    const current = await tx.siteSetting.findFirst({
      where,
      select: {
        key: true,
        version: true,
        schemaVersion: true,
        value: true,
        updatedAt: true
      }
    })
    if (!current) stale()
    const before = settingRows.display.parse(current)
    const { count } = await tx.siteSetting.updateMany({
      where,
      data: {
        value: command.display,
        version: { increment: 1 },
        updatedBy: actorId
      }
    })
    if (!count) stale()
    // Never persist potentially sensitive URL query strings in append-only history.
    return {
      action: 'settings.update',
      targetId: 'display',
      before: {
        version: before.version,
        hasBlog: !!before.value.blogUrl,
        hitokotoEnabled: before.value.hitokotoEnabled
      },
      after: {
        version: before.version + 1,
        hasBlog: !!command.display.blogUrl,
        hitokotoEnabled: command.display.hitokotoEnabled
      }
    }
  })
}
