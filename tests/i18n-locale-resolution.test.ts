import en from '@/messages/en.json'
import zh from '@/messages/zh-CN.json'
import fs from 'node:fs'
import path from 'node:path'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockCookieSet } = vi.hoisted(() => ({
  mockCookieSet: vi.fn()
}))

vi.mock('@/libs/dal/installation', () => ({ needsSetup: async () => false }))

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    set: mockCookieSet
  }))
}))

import { setLocaleAction } from '@/actions/locale'
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE_MAX_AGE,
  LOCALE_COOKIE_NAME,
  matchLegacyLocalePrefix,
  resolveLocaleFromAcceptLanguage,
  resolveRequestLocale
} from '@/libs/locale'
import { proxy } from '@/proxy'

describe('next-intl without-routing locale resolution & legacy prefix redirect', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('Accept-Language & cookie locale negotiation', () => {
    it('resolves zh / zh-* tags to zh-CN and respects q-values', () => {
      expect(resolveLocaleFromAcceptLanguage('zh-CN,zh;q=0.9,en;q=0.8')).toBe(
        'zh-CN'
      )
      expect(resolveLocaleFromAcceptLanguage('zh-TW;q=0.9,en-US;q=0.8')).toBe(
        'zh-CN'
      )
      expect(resolveLocaleFromAcceptLanguage('zh')).toBe('zh-CN')
      expect(resolveLocaleFromAcceptLanguage('en-US;q=0.5, zh-CN;q=0.9')).toBe(
        'zh-CN'
      )
      expect(
        resolveLocaleFromAcceptLanguage('fr-FR,zh-HK;q=0.7,en;q=0.5')
      ).toBe('zh-CN')
    })

    it('falls back to en for English, unsupported, wildcard, or empty headers', () => {
      expect(resolveLocaleFromAcceptLanguage('en-US,en;q=0.9')).toBe('en')
      expect(resolveLocaleFromAcceptLanguage('en-GB;q=0.9,zh-CN;q=0.8')).toBe(
        'en'
      )
      expect(resolveLocaleFromAcceptLanguage('ja-JP,ko-KR;q=0.8')).toBe(
        DEFAULT_LOCALE
      )
      expect(resolveLocaleFromAcceptLanguage('*')).toBe(DEFAULT_LOCALE)
      expect(resolveLocaleFromAcceptLanguage('')).toBe(DEFAULT_LOCALE)
      expect(resolveLocaleFromAcceptLanguage(null)).toBe(DEFAULT_LOCALE)
      expect(resolveLocaleFromAcceptLanguage('zh-CN;q=0')).toBe(DEFAULT_LOCALE)
    })

    it('prioritizes valid NEXT_LOCALE cookie over Accept-Language header', () => {
      expect(
        resolveRequestLocale({
          cookieLocale: 'zh-CN',
          acceptLanguage: 'en-US,en;q=0.9'
        })
      ).toBe('zh-CN')

      expect(
        resolveRequestLocale({
          cookieLocale: 'en',
          acceptLanguage: 'zh-CN,zh;q=0.9'
        })
      ).toBe('en')

      expect(
        resolveRequestLocale({
          cookieLocale: 'invalid-locale',
          acceptLanguage: 'zh-CN,zh;q=0.9'
        })
      ).toBe('zh-CN')

      expect(resolveRequestLocale({})).toBe(DEFAULT_LOCALE)
    })
  })

  it.each([
    ['zh-CN', 'en', '新建片段', '找不到页面'],
    ['en', 'zh', 'New Snippet', 'Page Not Found'],
    ['invalid', 'zh-TW', '新建片段', '找不到页面'],
    [undefined, 'de', 'New Snippet', 'Page Not Found']
  ])(
    'uses the negotiated dictionary for page titles (%s, %s)',
    (cookieLocale, acceptLanguage, home, missing) => {
      const locale = resolveRequestLocale({ cookieLocale, acceptLanguage })
      const { metadata } = { 'zh-CN': zh, en }[locale]
      expect(metadata.home.title).toBe(home)
      expect(metadata.notFound.title).toBe(missing)
      expect(Object.keys(zh.metadata)).toEqual(Object.keys(en.metadata))
    }
  )

  describe('Legacy locale prefix matching & proxy.ts redirects', () => {
    it('matches /en and /zh-CN prefixes without false positives', () => {
      expect(matchLegacyLocalePrefix('/zh-CN')).toEqual({
        locale: 'zh-CN',
        strippedPathname: '/'
      })
      expect(matchLegacyLocalePrefix('/zh-CN/v/abc123')).toEqual({
        locale: 'zh-CN',
        strippedPathname: '/v/abc123'
      })
      expect(matchLegacyLocalePrefix('/en/about')).toEqual({
        locale: 'en',
        strippedPathname: '/about'
      })
      expect(matchLegacyLocalePrefix('/english')).toBeNull()
      expect(matchLegacyLocalePrefix('/about')).toBeNull()
      expect(matchLegacyLocalePrefix('/')).toBeNull()
    })

    it('redirects legacy /zh-CN/... and /en/... URLs with 307, preserves query string, and sets NEXT_LOCALE cookie', async () => {
      const zhRoot = await proxy(new NextRequest('http://localhost:3000/zh-CN'))
      expect(zhRoot.status).toBe(307)
      expect(zhRoot.headers.get('location')).toBe('http://localhost:3000/')
      expect(zhRoot.cookies.get(LOCALE_COOKIE_NAME)?.value).toBe('zh-CN')

      const zhPaste = await proxy(
        new NextRequest('http://localhost:3000/zh-CN/v/abc123?raw=1')
      )
      expect(zhPaste.status).toBe(307)
      expect(zhPaste.headers.get('location')).toBe(
        'http://localhost:3000/v/abc123?raw=1'
      )
      expect(zhPaste.cookies.get(LOCALE_COOKIE_NAME)?.value).toBe('zh-CN')

      const enAbout = await proxy(
        new NextRequest('http://localhost:3000/en/about')
      )
      expect(enAbout.status).toBe(307)
      expect(enAbout.headers.get('location')).toBe(
        'http://localhost:3000/about'
      )
      expect(enAbout.cookies.get(LOCALE_COOKIE_NAME)?.value).toBe('en')
    })

    it('passes through normal public routes without redirects', async () => {
      for (const route of ['/', '/about', '/v/abc123', '/auth/signin']) {
        const res = await proxy(
          new NextRequest(`http://localhost:3000${route}`)
        )
        expect(res.headers.get('location')).toBeNull()
      }
    })
  })

  describe('setLocaleAction server action', () => {
    it('sets NEXT_LOCALE cookie for supported locales and ignores unsupported values', async () => {
      expect(await setLocaleAction('zh-CN')).toBe('zh-CN')
      expect(mockCookieSet).toHaveBeenCalledWith(LOCALE_COOKIE_NAME, 'zh-CN', {
        path: '/',
        maxAge: LOCALE_COOKIE_MAX_AGE,
        sameSite: 'lax'
      })

      mockCookieSet.mockClear()
      expect(await setLocaleAction('fr-FR')).toBeNull()
      expect(mockCookieSet).not.toHaveBeenCalled()
    })
  })

  describe('Architecture invariants', () => {
    it('removes app/[locale], libs/routing.ts, next-intl/middleware, and dynamic template message imports', () => {
      const repoRoot = process.cwd()
      expect(fs.existsSync(path.join(repoRoot, 'app/[locale]'))).toBe(false)
      expect(fs.existsSync(path.join(repoRoot, 'libs/routing.ts'))).toBe(false)

      const proxySrc = fs.readFileSync(path.join(repoRoot, 'proxy.ts'), 'utf8')
      expect(proxySrc).not.toContain('next-intl/middleware')

      const i18nSrc = fs.readFileSync(
        path.join(repoRoot, 'libs/i18n.tsx'),
        'utf8'
      )
      expect(i18nSrc).not.toContain('`@/messages/${')
      expect(i18nSrc).toContain('@/messages/zh-CN.json')
      expect(i18nSrc).toContain('@/messages/en.json')
    })
  })
})
