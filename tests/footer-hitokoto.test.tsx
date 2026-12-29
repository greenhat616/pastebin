// @vitest-environment jsdom

import { Footer } from '@/app/(app)/_components/layout/Footer'
import {
  DEFAULT_HITOKOTO_API_URL,
  fetchHitokoto,
  formatHitokotoAttribution,
  parseHitokotoPayload,
  resolveHitokotoApiUrl
} from '@/libs/hitokoto'
import enMessages from '@/messages/en.json'
import zhMessages from '@/messages/zh-CN.json'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

function renderFooter(
  hitokotoApiUrl: string | null,
  locale: 'zh-CN' | 'en' = 'zh-CN'
) {
  const messages = locale === 'zh-CN' ? zhMessages : enMessages
  return render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <Footer hitokotoApiUrl={hitokotoApiUrl} />
    </NextIntlClientProvider>
  )
}

function makeJsonResponse(body: unknown, ok = true): Response {
  return {
    ok,
    headers: new Headers({ 'content-type': 'application/json; charset=utf-8' }),
    text: async () => JSON.stringify(body)
  } as Response
}

describe('Hitokoto helper utilities', () => {
  it('defaults to v1.hitokoto.cn when env vars are unset', () => {
    expect(resolveHitokotoApiUrl({})).toBe(DEFAULT_HITOKOTO_API_URL)
  })

  it('supports custom server and public endpoints with server precedence', () => {
    expect(
      resolveHitokotoApiUrl({
        NEXT_PUBLIC_HITOKOTO_API_URL: 'https://custom-public.example/quote'
      })
    ).toBe('https://custom-public.example/quote')

    expect(
      resolveHitokotoApiUrl({
        HITOKOTO_API_URL: 'https://custom-server.example/quote',
        NEXT_PUBLIC_HITOKOTO_API_URL: 'https://custom-public.example/quote'
      })
    ).toBe('https://custom-server.example/quote')

    expect(
      resolveHitokotoApiUrl({
        HITOKOTO_API_URL: '/api/hitokoto'
      })
    ).toBe('/api/hitokoto')
  })

  it('disables Hitokoto when explicitly set to empty string, false, off, or invalid URL', () => {
    for (const disabled of [
      '',
      '   ',
      'false',
      'FALSE',
      'off',
      'OFF',
      'none',
      '0',
      'javascript:alert(1)',
      '//evil.example/quote',
      'not-a-valid-url'
    ]) {
      expect(resolveHitokotoApiUrl({ HITOKOTO_API_URL: disabled })).toBeNull()
      expect(
        resolveHitokotoApiUrl({ NEXT_PUBLIC_HITOKOTO_API_URL: disabled })
      ).toBeNull()
    }
  })

  it('parses JSON and plain-text payloads and formats bilingual attributions', () => {
    const parsed = parseHitokotoPayload({
      hitokoto: '凡是过往，皆为序章。',
      from: '暴风雨',
      from_who: '莎士比亚'
    })
    expect(parsed).toEqual({
      text: '凡是过往，皆为序章。',
      from: '暴风雨',
      fromWho: '莎士比亚'
    })
    expect(formatHitokotoAttribution(parsed!, 'zh-CN')).toBe('——《暴风雨》')
    expect(formatHitokotoAttribution(parsed!, 'en')).toBe('— 暴风雨')
    expect(
      formatHitokotoAttribution({ text: 'Hello', fromWho: 'Linus' }, 'zh-CN')
    ).toBe('—— Linus')
    expect(parseHitokotoPayload('  Stay hungry, stay foolish.  ')).toEqual({
      text: 'Stay hungry, stay foolish.'
    })
    expect(parseHitokotoPayload({ hitokoto: '   ' })).toBeNull()
  })

  it('silently returns null on timeout or non-2xx responses', async () => {
    vi.useFakeTimers()
    try {
      const slowFetch = vi.fn(
        (_url: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'))
            })
          })
      )
      const promise = fetchHitokoto(DEFAULT_HITOKOTO_API_URL, {
        timeoutMs: 2500,
        fetcher: slowFetch as unknown as typeof fetch
      })
      await vi.advanceTimersByTimeAsync(2500)
      await expect(promise).resolves.toBeNull()
    } finally {
      vi.useRealTimers()
    }

    const failedFetch = vi.fn(async () => makeJsonResponse({}, false))
    await expect(
      fetchHitokoto(DEFAULT_HITOKOTO_API_URL, {
        fetcher: failedFetch as unknown as typeof fetch
      })
    ).resolves.toBeNull()
  })
})

describe('Footer component', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('renders bilingual animated basil Copyright in zh-CN and en', () => {
    const fetchSpy = vi.fn()
    globalThis.fetch = fetchSpy as unknown as typeof fetch

    const { unmount } = renderFooter(null, 'zh-CN')
    expect(screen.getByText('新鲜现拌')).toBeInTheDocument()
    expect(screen.getByText('与代码')).toBeInTheDocument()
    expect(screen.getByText('Pesto')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/greenhat616/pesto'
    )
    expect(document.querySelector('footer svg')).not.toBeNull()
    expect(fetchSpy).not.toHaveBeenCalled()
    unmount()

    renderFooter(null, 'en')
    expect(screen.getByText('Freshly blended with')).toBeInTheDocument()
    expect(screen.getByText('& code')).toBeInTheDocument()
    expect(screen.getByText('Pesto')).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('loads Hitokoto quote and refreshes smoothly on click', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeJsonResponse({
          hitokoto: '凡是过往，皆为序章。',
          from: '暴风雨'
        })
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          hitokoto: '且将新火试新茶，诗酒趁年华。',
          from: '望江南'
        })
      )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    renderFooter(DEFAULT_HITOKOTO_API_URL, 'zh-CN')

    expect(screen.getByLabelText('加载一言')).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByText('凡是过往，皆为序章。')).toBeInTheDocument()
    })
    expect(screen.getByText('——《暴风雨》')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '换一条' }))

    await waitFor(() => {
      expect(
        screen.getByText('且将新火试新茶，诗酒趁年华。')
      ).toBeInTheDocument()
    })
    expect(screen.getByText('——《望江南》')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('silently hides the Hitokoto slot on initial failure without error text', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('network error'))
    globalThis.fetch = fetchMock as unknown as typeof fetch

    renderFooter(DEFAULT_HITOKOTO_API_URL, 'en')

    await waitFor(() => {
      expect(screen.queryByLabelText('Loading quote')).not.toBeInTheDocument()
    })

    expect(
      screen.queryByRole('button', { name: 'Next quote' })
    ).not.toBeInTheDocument()
    expect(screen.getByText('Freshly blended with')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'GitHub' })).toBeInTheDocument()
  })

  it('respects prefers-reduced-motion in Footer.module.css', () => {
    const cssPath = path.join(
      process.cwd(),
      'app',
      '(app)',
      '_components',
      'layout',
      'Footer.module.css'
    )
    const css = fs.readFileSync(cssPath, 'utf8')
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
  })
})
