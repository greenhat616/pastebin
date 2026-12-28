/**
 * Sanitize a callbackUrl so redirects can only target safe in-app relative paths.
 * Accepts:
 * - Single-leading-slash relative paths (e.g. "/dashboard?tab=1#top")
 * - Same-origin absolute http(s) URLs when `allowedOrigin` is provided (normalized to path+search+hash)
 * Rejects external origins, protocol-relative URLs ("//evil.com"), backslashes, control chars,
 * and non-http(s) schemes (e.g. "javascript:"), falling back to "/".
 */
export function sanitizeCallbackUrl(
  rawUrl?: string | null,
  allowedOrigin?: string
): string {
  if (!rawUrl) return '/'
  const trimmed = rawUrl.trim()
  if (!trimmed) return '/'

  // Reject ASCII control characters and backslashes (browsers treat "\" as "/" in URLs)
  if (/[\u0000-\u001F\u007F\\]/.test(trimmed)) return '/'

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) return '/'
    try {
      const sentinelOrigin = 'https://pastebin.invalid'
      const parsed = new URL(trimmed, sentinelOrigin)
      if (parsed.origin !== sentinelOrigin) return '/'
      return `${parsed.pathname}${parsed.search}${parsed.hash}`
    } catch {
      return '/'
    }
  }

  if (allowedOrigin) {
    try {
      const allowed = new URL(allowedOrigin)
      const parsed = new URL(trimmed)
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        parsed.origin === allowed.origin
      ) {
        return `${parsed.pathname}${parsed.search}${parsed.hash}`
      }
    } catch {
      return '/'
    }
  }

  return '/'
}
