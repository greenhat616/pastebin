import {
  LOCALE_COOKIE_MAX_AGE,
  LOCALE_COOKIE_NAME,
  matchLegacyLocalePrefix,
  type AppLocale
} from '@/libs/locale'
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
 * Next.js 16 lightweight request boundary proxy:
 * - Strips legacy `/en/...` and `/zh-CN/...` locale prefixes via 307 redirect
 *   while persisting the requested locale in `NEXT_LOCALE`.
 * - Uses Better Auth's official `getSessionCookie()` for optimistic redirects only.
 * - Authoritative DB session, role, and suspension verification happens in `libs/dal/auth.ts`.
 */
export function proxy(req: NextRequest) {
  const { pathname, search, origin } = req.nextUrl
  const legacyPrefix = matchLegacyLocalePrefix(pathname)
  const normalizedPath = legacyPrefix ? legacyPrefix.strippedPathname : pathname
  const legacyLocale = legacyPrefix ? legacyPrefix.locale : null
  const hasSessionCookie = Boolean(getSessionCookie(req))

  if (
    hasSessionCookie &&
    (normalizedPath === '/auth/signin' || normalizedPath === '/auth/signup')
  ) {
    const safeCallbackUrl = sanitizeCallbackUrl(
      req.nextUrl.searchParams.get('callbackUrl'),
      origin
    )
    return withLegacyLocaleCookie(
      NextResponse.redirect(new URL(safeCallbackUrl, origin)),
      legacyLocale
    )
  }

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

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)']
}
