import { routing } from '@/libs/navigation'
import { sanitizeCallbackUrl } from '@/utils/url'
import { getSessionCookie } from 'better-auth/cookies'
import createMiddleware from 'next-intl/middleware'
import { NextRequest, NextResponse } from 'next/server'

const handleI18nRouting = createMiddleware(routing)

const LOCALE_PREFIX_RE = new RegExp(`^/(${routing.locales.join('|')})(?=/|$)`)

function stripLocalePrefix(pathname: string): string {
  const stripped = pathname.replace(LOCALE_PREFIX_RE, '')
  return stripped || '/'
}

const PROTECTED_PREFIXES = ['/dashboard', '/admin', '/me'] as const

/**
 * Next.js 16 lightweight request boundary proxy:
 * - Uses Better Auth's official `getSessionCookie()` for optimistic redirects only.
 * - Authoritative DB session, role, and suspension verification happens in `libs/dal/auth.ts`.
 */
export function proxy(req: NextRequest) {
  const { pathname, search, origin } = req.nextUrl
  const normalizedPath = stripLocalePrefix(pathname)
  const hasSessionCookie = Boolean(getSessionCookie(req))

  if (
    hasSessionCookie &&
    (normalizedPath === '/auth/signin' || normalizedPath === '/auth/signup')
  ) {
    const safeCallbackUrl = sanitizeCallbackUrl(
      req.nextUrl.searchParams.get('callbackUrl'),
      origin
    )
    return NextResponse.redirect(new URL(safeCallbackUrl, origin))
  }

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) =>
      normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`)
  )
  if (isProtected && !hasSessionCookie) {
    const signInUrl = new URL('/auth/signin', origin)
    signInUrl.searchParams.set('callbackUrl', `${pathname}${search}`)
    return NextResponse.redirect(signInUrl)
  }

  return handleI18nRouting(req)
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)']
}
