'use server'
import { randomUUID } from 'node:crypto'
import { cookies } from 'next/headers'
import { env } from '@/env.mjs'
import { getCurrentSession } from '@/libs/dal/auth'
import { ActionError, publicActionClient } from '@/libs/safe-action'
import { authAction, proofSchema } from '@/libs/captcha/proof'
import { authPolicy, guestCookie, guestSubject } from '@/libs/captcha/auth'
import { issueChallenge, verifyChallenge } from '@/libs/captcha/challenges'
import {
  signTicket,
  signupContext,
  ticketName,
  ticketOptions
} from '@/libs/captcha/passkey'

export const authChallengeAction = publicActionClient
  .metadata({ actionName: 'authChallenge' })
  .inputSchema(authAction)
  .action(async ({ parsedInput: action }) => {
    if (!(await authPolicy(action))) return { required: false as const }
    const session = await getCurrentSession()
    if (action === 'verify_resend' && !session)
      throw new ActionError('UNAUTHORIZED', 'errors.unauthorized')
    if (action === 'signup_passkey' && session)
      return { required: false as const }
    const jar = await cookies()
    let subject = session
      ? 'session:' + session.session.id
      : guestSubject(jar.get(guestCookie)?.value)
    if (!subject) {
      const id = randomUUID()
      jar.set(guestCookie, id, {
        httpOnly: true,
        sameSite: 'lax',
        secure: new URL(env.NEXT_PUBLIC_APP_URL).protocol === 'https:',
        path: '/',
        maxAge: 3600
      })
      subject = guestSubject(id)
    }
    return issueChallenge({ action, subject, target: '' })
  })

export const preparePasskeySignupAction = publicActionClient
  .metadata({ actionName: 'preparePasskeySignup' })
  .inputSchema(signupContext.extend({ captcha: proofSchema }))
  .action(async ({ parsedInput }) => {
    const action = 'signup_passkey'
    const version = await authPolicy(action)
    const jar = await cookies()
    const subject = guestSubject(jar.get(guestCookie)?.value)
    const { captcha, ...signup } = parsedInput
    if (
      !version ||
      !subject ||
      (await getCurrentSession()) ||
      (await verifyChallenge({ action, subject, target: '' }, captcha)) !==
        'PASSED'
    )
      throw new ActionError('VALIDATION_FAILED', 'errors.captcha_required')
    jar.set(
      ticketName,
      await signTicket(subject, captcha.challengeId, signup, version),
      ticketOptions()
    )
    return { ready: true }
  })
