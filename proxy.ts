import { Role } from '@/enums/user'
import { authConfig } from '@/libs/auth/config/edge'
import { routing } from '@/libs/navigation'
import { sanitizeCallbackUrl } from '@/utils/url'
import NextAuth from 'next-auth'
import createMiddleware from 'next-intl/middleware'
import { NextResponse } from 'next/server'

const { auth } = NextAuth(authConfig)
const handleI18nRouting = createMiddleware(routing)

export const proxy = auth((req) => {
  const { pathname, search } = req.nextUrl

  if (
    req.auth &&
    (pathname === '/auth/signin' || pathname === '/auth/signup')
  ) {
    const safeCallbackUrl = sanitizeCallbackUrl(
      req.nextUrl.searchParams.get('callbackUrl'),
      req.nextUrl.origin
    )
    return NextResponse.redirect(new URL(safeCallbackUrl, req.nextUrl.origin))
  }

  if (pathname.startsWith('/admin')) {
    if (!req.auth) {
      const signInUrl = new URL('/auth/signin', req.nextUrl.origin)
      signInUrl.searchParams.set('callbackUrl', `${pathname}${search}`)
      return NextResponse.redirect(signInUrl)
    }
    if (req.auth.user?.role !== Role.Admin) {
      return NextResponse.redirect(new URL('/', req.nextUrl.origin))
    }
  }

  if (pathname.startsWith('/me') && !req.auth) {
    const signInUrl = new URL('/auth/signin', req.nextUrl.origin)
    signInUrl.searchParams.set('callbackUrl', `${pathname}${search}`)
    return NextResponse.redirect(signInUrl)
  }

  return handleI18nRouting(req)
})

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)']
}
