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

async function needsSetup() {
  if (process.env.PESTO_EDGE_PROXY !== '1') {
    const installation = await import('@/libs/dal/installation')
    return installation.needsSetup()
  }

  // Use the configured deployment, never a client-supplied Host header.
  const url = new URL('/api/installation', process.env.NEXT_PUBLIC_APP_URL)
  const response = await fetch(url, {
    cache: 'no-store',
    redirect: 'error'
  })
  if (!response.ok) throw new Error('Installation check failed')
  const setup: unknown = await response.json()
  if (typeof setup !== 'boolean') throw new Error('Invalid installation status')
  return setup
}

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
    const headers = new Headers(req.headers)
    headers.set(
      'x-pesto-callback',
      sanitizeCallbackUrl(req.nextUrl.searchParams.get('callbackUrl'), origin)
    )
    return NextResponse.next({ request: { headers } })
  }
  // Presentation hint only. The console still authenticates every read.
  const admin =
    normalizedPath === '/admin' || normalizedPath.startsWith('/admin/')
  if (admin || req.headers.has('x-pesto-admin-view')) {
    const headers = new Headers(req.headers)
    if (admin) headers.set('x-pesto-admin-view', '1')
    else headers.delete('x-pesto-admin-view')
    return NextResponse.next({ request: { headers } })
  }
  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)']
}
