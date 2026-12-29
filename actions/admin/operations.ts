'use server'
import { adminActionClient } from '@/libs/safe-action'
import { requireWrites } from '@/libs/dal/admin/console'
import { batchSchema, moderateBatch } from '@/libs/services/admin/batch'
import { cleanupExpired } from '@/libs/services/tasks/cleanup-expired'
import { retryRefreshes } from '@/libs/services/tasks/refresh'
import { evidence } from '@/libs/services/admin/governance'
import { displayCommand, saveDisplay } from '@/libs/services/admin/settings'
import { getLocale } from 'next-intl/server'
import {
  mailCommand,
  saveMailSettings,
  sendTestMail,
  testCommand
} from '@/libs/services/admin/mail'
import {
  captchaCommand,
  startCommand,
  finishCommand,
  saveCaptcha,
  startCaptchaTest,
  finishCaptchaTest
} from '@/libs/services/admin/captcha'
import { z } from 'zod'

export const batchPastesAction = adminActionClient
  .metadata({ actionName: 'batchPastes' })
  .inputSchema(batchSchema)
  .action(({ parsedInput }) => moderateBatch(parsedInput))

export const runCleanupAction = adminActionClient
  .metadata({ actionName: 'runCleanup' })
  .inputSchema(z.strictObject({ ...evidence, confirmed: z.literal(true) }))
  .action(async ({ ctx, parsedInput }) => {
    return cleanupExpired({
      session: ctx.session,
      requestId: parsedInput.requestId,
      reason: parsedInput.reason
    })
  })

export const retryCacheAction = adminActionClient
  .metadata({ actionName: 'retryCache' })
  .inputSchema(z.strictObject({ requestId: z.uuid() }))
  .action(async ({ parsedInput }) => {
    requireWrites('system')
    return retryRefreshes(parsedInput.requestId)
  })

export const saveDisplaySettingsAction = adminActionClient
  .metadata({ actionName: 'saveDisplaySettings' })
  .inputSchema(displayCommand)
  .action(({ parsedInput }) => saveDisplay(parsedInput))

export const saveMailSettingsAction = adminActionClient
  .metadata({ actionName: 'saveMailSettings' })
  .inputSchema(mailCommand)
  .action(({ parsedInput }) => saveMailSettings(parsedInput))

export const sendTestMailAction = adminActionClient
  .metadata({ actionName: 'sendTestMail' })
  .inputSchema(testCommand)
  .action(async ({ parsedInput }) =>
    sendTestMail(parsedInput, await getLocale())
  )

export const saveCaptchaSettingsAction = adminActionClient
  .metadata({ actionName: 'saveCaptchaSettings' })
  .inputSchema(captchaCommand)
  .action(({ parsedInput }) => saveCaptcha(parsedInput))
export const startCaptchaTestAction = adminActionClient
  .metadata({ actionName: 'startCaptchaTest' })
  .inputSchema(startCommand)
  .action(({ ctx, parsedInput }) => startCaptchaTest(ctx.session, parsedInput))
export const finishCaptchaTestAction = adminActionClient
  .metadata({ actionName: 'finishCaptchaTest' })
  .inputSchema(finishCommand)
  .action(({ ctx, parsedInput }) => finishCaptchaTest(ctx.session, parsedInput))
