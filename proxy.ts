import {
  LOCALE_COOKIE_MAX_AGE,
  LOCALE_COOKIE_NAME,
  matchLegacyLocalePrefix,
  type AppLocale
} from '@/libs/locale'
import { clientRequestHeaders } from '@/libs/request/client-ip'
import { sanitizeCallbackUrl } from '@/utils/url'
import { getSessionCookie } from 'better-auth/cookies'
import { NextRequest, NextResponse } from 'next/server'

const PROTECTED_PREFIXES = ['/dashboard', '/admin', '/me'] as const

function withLegacyLocaleCookie(
  res: NextResponse,
  locale: AppLocale | null
): NextResponse {
  if (locale) {
    res.cookies.set(LOCALE_COOKIE_NAME, locale, {
      path: '/',
      maxAge: LOCALE_COOKIE_MAX_AGE,
      sameSite: 'lax'
    })
  }
  return res
}

/**
 * Next.js 16 request boundary proxy:
 * - Strips legacy `/en/...` and `/zh-CN/...` locale prefixes via 307 redirect
 *   while persisting the requested locale in `NEXT_LOCALE`.
 * - Uses Better Auth's official `getSessionCookie()` for optimistic redirects only.
 * - Authoritative DB session, role, and suspension verification happens in `libs/dal/auth.ts`.
 */
export function proxy(req: NextRequest) {
  const { pathname, search, origin } = req.nextUrl
  const headers = clientRequestHeaders(req)
  headers.delete('x-pesto-admin-view')
  headers.delete('x-pesto-callback')
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    return NextResponse.next({ request: { headers } })
  }
  const legacyPrefix = matchLegacyLocalePrefix(pathname)
  const normalizedPath = legacyPrefix ? legacyPrefix.strippedPathname : pathname
  const legacyLocale = legacyPrefix ? legacyPrefix.locale : null
  const hasSessionCookie = Boolean(getSessionCookie(req))

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) =>
      normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`)
  )
  if (isProtected && !hasSessionCookie) {
    const signInUrl = new URL('/auth/signin', origin)
    signInUrl.searchParams.set('callbackUrl', `${normalizedPath}${search}`)
    return withLegacyLocaleCookie(
      NextResponse.redirect(signInUrl),
      legacyLocale
    )
  }

  if (legacyPrefix) {
    return withLegacyLocaleCookie(
      NextResponse.redirect(new URL(`${normalizedPath}${search}`, origin)),
      legacyLocale
    )
  }

  // A revoked cookie must not bounce the login page back to the dashboard.
  // Only the server layout can decide whether to use this callback.
  if (hasSessionCookie && normalizedPath === '/auth/signin') {
    headers.set(
      'x-pesto-callback',
      sanitizeCallbackUrl(req.nextUrl.searchParams.get('callbackUrl'), origin)
    )
  }
  // Presentation hint only. The console still authenticates every read.
  const admin =
    normalizedPath === '/admin' || normalizedPath.startsWith('/admin/')
  if (admin) headers.set('x-pesto-admin-view', '1')
  return NextResponse.next({ request: { headers } })
}

export const config = {
  matcher: ['/api/:path*', '/((?!_next|_vercel|.*\\..*).*)']
}
