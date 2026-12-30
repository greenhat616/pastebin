import 'server-only'
import { randomUUID } from 'node:crypto'
import { env } from '@/env.mjs'
import { Role } from '@/enums/user'
import { readSettingFromPrimary } from '@/libs/dal/settings'
import client from '@/libs/prisma/client'
import { mailbox } from './address'
import { healthCheck, providerId, verificationAvailable } from './config'
import { provider, type MailCode } from './providers'
import { renderMessage, type Delivery } from './templates'

async function deliver(
  input: Delivery,
  attemptId: string,
  signal: AbortSignal
): Promise<MailCode> {
  if (env.MAIL_FORCE_OFF === 'true' || providerId() === 'none')
    return 'DISABLED'
  if (!mailbox(input.to)) return 'RECIPIENT'
  const current = await client.user.findFirst({
    where: {
      id: input.userId,
      email: input.to,
      isSuspend: false,
      deletedAt: null,
      ...(input.kind === 'test'
        ? { role: Role.Admin }
        : input.kind === 'verify'
          ? { emailVerified: false }
          : {})
    },
    select: { role: true }
  })
  if (!current) return 'RECIPIENT'
  signal.throwIfAborted()
  // The last database read before egress bypasses all three snapshot layers.
  const { value } = await readSettingFromPrimary('mail')
  if (
    !value.enabled ||
    (input.kind === 'reset' && !value.passwordReset) ||
    (input.kind === 'test' && !healthCheck().ready) ||
    (input.kind === 'verify' && !verificationAvailable(value, current.role))
  )
    return 'DISABLED'
  signal.throwIfAborted()
  return provider.send(renderMessage(input), attemptId, signal)
}

export async function dispatchMail(input: Delivery) {
  const started = Date.now()
  const attemptId = randomUUID()
  const controller = new AbortController()
  const timeout = input.kind === 'reset' ? 2500 : 3000
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<MailCode>((resolve) => {
    timer = setTimeout(() => {
      controller.abort()
      resolve('TIMEOUT')
    }, timeout)
  })
  let code: MailCode
  try {
    code = await Promise.race([
      deliver(input, attemptId, controller.signal),
      deadline
    ])
  } catch {
    code = controller.signal.aborted ? 'TIMEOUT' : 'UNAVAILABLE'
  } finally {
    clearTimeout(timer)
  }
  return {
    provider: providerId(),
    requestId: attemptId,
    elapsedMs: Date.now() - started,
    code
  }
}
