import { createNavigation } from 'next-intl/navigation'
import { defineRouting } from 'next-intl/routing'

export const config = {
  locales: ['en', 'zh-CN'] as const,
  defaultLocale: 'en' as const
}

export const pathnames = {
  '/auth/signin': '/auth/signin',
  '/auth/signout': '/auth/signout',
  '/auth/error': '/auth/error',
  '/auth/signup': '/auth/signup',
  '/auth/password/reset': '/auth/password/reset',
  '/auth/password/reset/[token]': '/auth/password/reset/[token]',
  '/': '/',
  '/gist': '/gist',
  '/about': '/about',
  '/v/[uuid]': '/v/[uuid]',
  '/dashboard': '/dashboard',
  '/dashboard/notifications': '/dashboard/notifications',
  '/dashboard/snippets': '/dashboard/snippets',
  '/dashboard/settings': '/dashboard/settings'
} as const

export const routing = defineRouting({
  locales: config.locales,
  defaultLocale: config.defaultLocale,
  localePrefix: 'never',
  pathnames
})

export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing)
