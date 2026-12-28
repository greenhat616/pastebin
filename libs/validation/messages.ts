export type TranslatorLike = {
  (key: string): string
  has?: (key: string) => boolean
}

function extractRawMessage(error: unknown): string | undefined {
  if (!error) return undefined
  if (typeof error === 'string') return error
  if (
    typeof error === 'object' &&
    'message' in error &&
    typeof (error as { message?: unknown }).message === 'string'
  ) {
    return (error as { message: string }).message
  }
  return undefined
}

/**
 * Translates a plain i18n message key if present in the active translator,
 * otherwise returns the raw message string unchanged.
 */
export function resolveMessage(
  message: string | undefined,
  t?: TranslatorLike
): string | undefined {
  if (!message) return undefined
  if (!t) return message
  if (typeof t.has === 'function') {
    return t.has(message) ? t(message) : message
  }
  return message
}

/**
 * Resolves the first validation error for a field, preferring client-side
 * TanStack Form errors and falling back to server-side next-safe-action
 * flattened fieldErrors.
 */
export function getFieldError(
  clientErrors: readonly unknown[] | undefined,
  serverFieldErrors: readonly string[] | undefined,
  t?: TranslatorLike
): string | undefined {
  const clientMsg = clientErrors
    ?.map(extractRawMessage)
    .find((msg): msg is string => Boolean(msg))
  const raw = clientMsg ?? serverFieldErrors?.[0]
  return resolveMessage(raw, t)
}
