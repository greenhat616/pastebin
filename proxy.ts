import { needsSetup } from '@/libs/dal/installation'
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
 * Next.js 16 request boundary proxy:
 * - Strips legacy `/en/...` and `/zh-CN/...` locale prefixes via 307 redirect
 *   while persisting the requested locale in `NEXT_LOCALE`.
 * - Uses Better Auth's official `getSessionCookie()` for optimistic redirects only.
 * - Authoritative DB session, role, and suspension verification happens in `libs/dal/auth.ts`.
 */
export async function proxy(req: NextRequest) {
  const { pathname, search, origin } = req.nextUrl
  const legacyPrefix = matchLegacyLocalePrefix(pathname)
  const normalizedPath = legacyPrefix ? legacyPrefix.strippedPathname : pathname
  const legacyLocale = legacyPrefix ? legacyPrefix.locale : null
  const hasSessionCookie = Boolean(getSessionCookie(req))

  // Redirect before streaming any page. Never replay writes against signup.
  if (
    (req.method === 'GET' || req.method === 'HEAD') &&
    !normalizedPath.startsWith('/auth/signup') &&
    !normalizedPath.startsWith('/api/') &&
    !normalizedPath.startsWith('/_next/') &&
    !normalizedPath.includes('.') &&
    !/^\/v\/[^/]+\/raw\/?$/.test(normalizedPath) &&
    (await needsSetup())
  ) {
    const response = NextResponse.redirect(new URL('/auth/signup', origin))
    response.headers.set('Cache-Control', 'private, no-store')
    return withLegacyLocaleCookie(response, legacyLocale)
  }

  // Signup also serves first-run setup. Its server layout verifies the session.
  if (hasSessionCookie && normalizedPath === '/auth/signin') {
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
