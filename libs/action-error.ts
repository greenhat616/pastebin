export type ActionErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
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
