import { verifyStepUpCookie } from '@/libs/auth/step-up'
import { StepUpPurposeSchema } from '@/libs/auth/step-up-types'
import {
  getCurrentSession,
  getCurrentSessionId,
  getCurrentUserAuthRecord
} from '@/libs/dal/auth'
import { getTranslations } from 'next-intl/server'
import { createSafeActionClient } from 'next-safe-action'
import crypto from 'node:crypto'
import 'server-only'
import { z } from 'zod'

export type ActionErrorCode =
  | 'UNAUTHORIZED'
  | 'ACCOUNT_SUSPENDED'
  | 'STEP_UP_REQUIRED'
  | 'VALIDATION_FAILED'
  | 'NO_AUTHENTICATOR_FOUND'
  | 'LAST_AUTH_METHOD'
  | 'EMAIL_ALREADY_TAKEN'
  | 'INVALID_CREDENTIALS'
  | 'WEBAUTHN_INVALID'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'OPERATION_FAILED'
  | 'INTERNAL_ERROR'

export type ActionServerError = {
  code: ActionErrorCode
  message: string
  traceId?: string
}

export class ActionError extends Error {
  readonly code: ActionErrorCode
  readonly messageKey: string
  readonly values?: Record<string, string | number>
  readonly fallbackMessage?: string

  constructor(
    code: ActionErrorCode,
    messageKey: string,
    options?: {
      values?: Record<string, string | number>
      fallbackMessage?: string
    }
  ) {
    super(options?.fallbackMessage ?? messageKey)
    this.name = 'ActionError'
    this.code = code
    this.messageKey = messageKey
    this.values = options?.values
    this.fallbackMessage = options?.fallbackMessage
  }
}

export async function resolveServerMessage(
  messageKey: string,
  values?: Record<string, string | number>,
  fallbackMessage?: string
): Promise<string> {
  try {
    const t = await getTranslations()
    if (typeof t.has === 'function' && t.has(messageKey)) {
      return t(messageKey, values)
    }
    const translated = t(messageKey, values)
    if (
      translated &&
      !translated.startsWith('`getMessageFallback` called for')
    ) {
      return translated
    }
  } catch {
    // Fallback when executed outside a Next.js request context (e.g. unit tests)
  }
  return fallbackMessage ?? messageKey
}

const ActionMetadataSchema = z.object({
  actionName: z.string().min(1),
  stepUpPurpose: StepUpPurposeSchema.optional()
})

/**
 * Layer 1: Public Safe Action Client
 * - Standard Schema v1 (Zod 4) with flattened fieldErrors
 * - Structured ActionError -> localized i18n message
 * - Unexpected error -> sanitized traceId without logging user inputs
 * - Automatically rethrows Next.js navigation errors (redirect/notFound)
 */
export const publicActionClient = createSafeActionClient({
  defineMetadataSchema: () => ActionMetadataSchema,
  defaultValidationErrorsShape: 'flattened',
  async handleServerError(error, utils): Promise<ActionServerError> {
    if (error instanceof ActionError) {
      const message = await resolveServerMessage(
        error.messageKey,
        error.values,
        error.fallbackMessage
      )
      return {
        code: error.code,
        message
      }
    }

    const traceId = crypto.randomUUID().slice(0, 8)
    console.error('[safe-action]', {
      actionName: utils.metadata?.actionName ?? 'unknown',
      traceId,
      errorName: error instanceof Error ? error.name : 'UnknownError'
    })

    const message = await resolveServerMessage(
      'errors.internal_error',
      undefined,
      'Something went wrong while executing the operation.'
    )

    return {
      code: 'INTERNAL_ERROR',
      message,
      traceId
    }
  }
})

/**
 * Layer 2: Authenticated Safe Action Client
 * - Deduplicates session lookup via React.cache() DAL
 * - Re-verifies user exists, is not deleted, and is not suspended on every write
 */
export const authActionClient = publicActionClient.use(async ({ next }) => {
  const session = await getCurrentSession()
  if (!session?.user?.id) {
    throw new ActionError('UNAUTHORIZED', 'errors.unauthorized', {
      fallbackMessage: 'Authentication required.'
    })
  }

  const user = await getCurrentUserAuthRecord()
  if (!user || user.deletedAt) {
    throw new ActionError('UNAUTHORIZED', 'errors.unauthorized', {
      fallbackMessage: 'Authentication required.'
    })
  }

  if (user.isSuspend) {
    throw new ActionError('ACCOUNT_SUSPENDED', 'errors.account_suspended', {
      fallbackMessage: 'Your account has been suspended.'
    })
  }

  return next({
    ctx: {
      session,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        avatar: user.avatar,
        website: user.website,
        bio: user.bio,
        role: user.role,
        isSuspend: user.isSuspend
      }
    }
  })
})

/**
 * Layer 3: Step-up Re-authenticated Safe Action Client
 * - Requires fresh jose JWE step-up token bound to userId + sessionId + purpose
 */
export const stepUpActionClient = authActionClient.use(
  async ({ ctx, metadata, next }) => {
    const sessionId = await getCurrentSessionId(ctx.user.id)
    try {
      const stepUpClaims = await verifyStepUpCookie({
        expectedUserId: ctx.user.id,
        expectedSessionId: sessionId,
        expectedPurpose: metadata?.stepUpPurpose
      })
      return next({
        ctx: {
          ...ctx,
          stepUpVerified: true as const,
          stepUpClaims
        }
      })
    } catch {
      throw new ActionError('STEP_UP_REQUIRED', 'errors.step_up_required', {
        fallbackMessage: 'Additional verification is required.'
      })
    }
  }
)
