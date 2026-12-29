import { ActionError, type ActionServerError } from '@/libs/action-error'
import { requireActiveSession, requireAdmin } from '@/libs/dal/admin/auth'
import { isSessionFresh } from '@/libs/dal/auth'
import { getTranslations } from 'next-intl/server'
import { createSafeActionClient } from 'next-safe-action'
import crypto from 'node:crypto'
import 'server-only'
import { z } from 'zod'

export {
  ActionError,
  type ActionErrorCode,
  type ActionServerError
} from '@/libs/action-error'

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
  actionName: z.string().min(1)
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
 * - Deduplicates Better Auth session lookup via React.cache() DAL
 * - Re-verifies user exists, is not deleted, and is not suspended on every write
 */
export const authActionClient = publicActionClient.use(async ({ next }) => {
  return next({ ctx: await requireActiveSession() })
})

// Mutating admin actions require a fresh, live administrator session by default.
export const adminActionClient = publicActionClient.use(async ({ next }) => {
  return next({ ctx: await requireAdmin({ fresh: true }) })
})

/**
 * Layer 3: Step-up Fresh Session Safe Action Client
 * - Enforces Better Auth `freshAge` (session created/re-authenticated within 15 minutes)
 */
export const stepUpActionClient = authActionClient.use(
  async ({ ctx, next }) => {
    if (!isSessionFresh(ctx.session)) {
      throw new ActionError('STEP_UP_REQUIRED', 'errors.step_up_required', {
        fallbackMessage: 'Additional verification is required.'
      })
    }

    return next({
      ctx: {
        ...ctx,
        stepUpVerified: true as const
      }
    })
  }
)
