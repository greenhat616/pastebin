import { env } from '@/env.mjs'
import 'server-only'

export type PasswordResetEmailPayload = {
  to: string
  url: string
  token: string
}

export type PasswordResetDeliveryResult =
  | { delivered: true; transport: 'resend' | 'console' }
  | { delivered: false; transport: 'noop' }

/**
 * Sends a password reset email via Resend when `RESEND_API_KEY` + `EMAIL_FROM`
 * are configured. Otherwise falls back to a safe development log so local/preview
 * environments work without blocking required email secrets.
 */
export async function sendPasswordResetEmail(
  payload: PasswordResetEmailPayload
): Promise<PasswordResetDeliveryResult> {
  if (env.RESEND_API_KEY && env.EMAIL_FROM) {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [payload.to],
        subject: 'Reset your PasteBin password',
        html: `<p>You requested a password reset for your PasteBin account.</p><p><a href="${payload.url}">Reset Password</a></p><p>If you did not request this, you can safely ignore this email.</p>`
      })
    })
    if (!response.ok) {
      throw new Error(
        `Password reset email delivery failed (${response.status})`
      )
    }
    return { delivered: true, transport: 'resend' }
  }

  if (env.NODE_ENV !== 'production') {
    console.info('[auth][password-reset] dev email dispatch', {
      to: payload.to,
      url: payload.url
    })
    return { delivered: true, transport: 'console' }
  }

  console.warn(
    '[auth][password-reset] RESEND_API_KEY / EMAIL_FROM not configured; skipping email dispatch'
  )
  return { delivered: false, transport: 'noop' }
}
