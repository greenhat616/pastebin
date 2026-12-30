// @vitest-environment jsdom

import Navigation from '@/app/(app)/_components/layout/header/Navigation'
import AsideNav from '@/app/(app)/dashboard/_components/aside-nav'
import Snippet from '@/app/(app)/dashboard/snippets/_components/snippet'
import ShikiHeader from '@/app/(app)/v/[cuid]/_components/shiki/Header'
import AnimatedLogo from '@/components/animated-logo'
import { fluentEmojiPresets } from '@/components/fluent-emoji-presets'
import { Provider } from '@/components/ui/provider'
import { dashboardConfig } from '@/config/dashboard'
import { PasteType } from '@/enums/paste'
import { type Paste } from '@/generated/prisma/client'
import {
  getStaggerDelay,
  MOTION_EASE,
  MOTION_ENTER,
  MOTION_EXIT,
  MOTION_MICRO,
  MOTION_SPRING
} from '@/libs/motion'
import enMessages from '@/messages/en.json'
import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockPathname } = vi.hoisted(() => ({
  mockPathname: { value: '/' }
}))

vi.mock('@/actions/content-captcha', () => ({
  contentChallengeAction: async () => ({ data: { required: false } })
}))
vi.mock('@/libs/navigation', () => ({
  Link: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: React.ReactNode
    className?: string
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  usePathname: () => mockPathname.value,
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn()
  })
}))

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname.value
}))

vi.mock('@/actions/paste', () => ({
  upgradePasteToGistAction: vi.fn(),
  deletePasteAction: vi.fn()
}))

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <Provider defaultTheme="light" enableSystem={false}>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {ui}
      </NextIntlClientProvider>
    </Provider>
  )
}

function collectTsFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  const results: string[] = []
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath))
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(fullPath)
    }
  }
  return results
}

describe('Site-wide Motion UX system', () => {
  beforeEach(() => {
    mockPathname.value = '/'
  })

  describe('libs/motion tokens', () => {
    it('exports standard motion presets and caps stagger delay at 6 items (240ms)', () => {
      expect(MOTION_SPRING).toEqual({
        type: 'spring',
        stiffness: 420,
        damping: 34
      })
      expect(MOTION_EASE).toEqual([0.22, 1, 0.36, 1])
      expect(MOTION_MICRO).toEqual({
        duration: 0.12,
        ease: [0.2, 0, 0, 1]
      })
      expect(MOTION_ENTER).toEqual({
        duration: 0.22,
        ease: [0.22, 1, 0.36, 1]
      })
      expect(MOTION_EXIT).toEqual({
        duration: 0.15,
        ease: [0.4, 0, 1, 1]
      })

      expect(getStaggerDelay(-2)).toBe(0)
      expect(getStaggerDelay(0)).toBe(0)
      expect(getStaggerDelay(1)).toBeCloseTo(0.04)
      expect(getStaggerDelay(6)).toBeCloseTo(0.24)
      expect(getStaggerDelay(20)).toBeCloseTo(0.24)
    })
  })

  describe('LazyMotion strict compliance', () => {
    it('ensures zero motion.* usages remain in app/ or components/', () => {
      const repoRoot = process.cwd()
      const files = [
        ...collectTsFiles(path.join(repoRoot, 'app')),
        ...collectTsFiles(path.join(repoRoot, 'components'))
      ]
      const offending: string[] = []
      for (const file of files) {
        const src = fs.readFileSync(file, 'utf8')
        if (/\bmotion\.[a-zA-Z]/.test(src)) {
          offending.push(path.relative(repoRoot, file))
        }
      }
      expect(offending).toEqual([])
    })

    it('uses React 19 native ViewTransition in PageTransition without invalid next.config flags', () => {
      const pageTransitionSrc = fs.readFileSync(
        path.join(process.cwd(), 'components/page-transition.tsx'),
        'utf8'
      )
      expect(pageTransitionSrc).toContain('ViewTransition')

      const configSrc = fs.readFileSync(
        path.join(process.cwd(), 'next.config.js'),
        'utf8'
      )
      expect(configSrc).not.toMatch(/viewTransition\s*:/)
    })
  })

  describe('AnimatedLogo', () => {
    it('ships 50 local Fluent SVGs with unique IDs and self-contained references', () => {
      const dir = path.join(process.cwd(), 'public/fluent-emoji')
      const files = fs.readdirSync(dir).filter((name) => name.endsWith('.svg'))
      expect(new Set(fluentEmojiPresets).size).toBe(50)
      expect(files.sort()).toEqual(
        fluentEmojiPresets.map((slug) => `${slug}.svg`).sort()
      )

      const ids = new Set<string>()
      for (const slug of fluentEmojiPresets) {
        const svg = fs.readFileSync(path.join(dir, `${slug}.svg`), 'utf8')
        const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
        expect(doc.documentElement.localName, slug).toBe('svg')
        expect(doc.documentElement.getAttribute('viewBox')).toBe('0 0 32 32')
        expect(
          doc.querySelector('path, circle, ellipse, rect'),
          slug
        ).toBeTruthy()
        for (const { id } of doc.querySelectorAll('[id]')) {
          expect(id.startsWith(`${slug}-`), id).toBe(true)
          expect(ids.has(id), id).toBe(false)
          ids.add(id)
        }
        for (const [, ref] of svg.matchAll(/(?:url\(|href=")([^")]+)/g)) {
          expect(ref.startsWith('#'), ref).toBe(true)
          expect(doc.getElementById(ref.slice(1)), ref).toBeTruthy()
        }
      }
    })

    it('cycles every preset independently and resets to the path hash on navigation', () => {
      const logos = () => (
        <Provider>
          <AnimatedLogo />
          <AnimatedLogo />
        </Provider>
      )
      const { container, rerender } = render(logos())
      const images = () =>
        Array.from(container.querySelectorAll('img'), (img) =>
          img.getAttribute('src')
        )
      const initial = '/fluent-emoji/pile-of-poo.svg'
      expect(images()).toEqual([initial, initial])
      const button = screen.getAllByRole('button')[0]
      for (let i = 1; i <= 50; i++) {
        fireEvent.click(button)
        const slug = fluentEmojiPresets[(47 + i) % 50]
        expect(images()).toEqual([`/fluent-emoji/${slug}.svg`, initial])
      }
      fireEvent.click(button)
      mockPathname.value = '/auth/signin'
      rerender(logos())
      expect(images()[0]).not.toBe(initial)
      expect(images()[0]).toBe(images()[1])
      mockPathname.value = '/'
      rerender(logos())
      expect(images()).toEqual([initial, initial])
    })

    it('uses centered 40x40 container and full-size inner emoji span by default', () => {
      const { container } = renderWithProviders(<AnimatedLogo />)
      const emoji = screen.getByRole('img')
      const outer = emoji.parentElement as HTMLElement

      expect(outer.className).toContain('inline-flex')
      expect(outer.className).toContain('items-center')
      expect(outer.className).toContain('justify-center')
      expect(outer.className).toContain('origin-center')
      expect(outer.className).toContain('w-10')
      expect(outer.className).toContain('h-10')

      expect(emoji.className).toContain('w-full')
      expect(emoji.className).toContain('h-full')
      expect(emoji.className).toContain('text-3xl')
      expect(container).toBeTruthy()
    })

    it('omits conflicting w-10/h-10 and text-3xl when Header passes h-8 w-8 and text-2xl', () => {
      renderWithProviders(
        <AnimatedLogo
          className="header-logo h-8 w-8"
          emojiClassName="text-2xl"
        />
      )
      const emoji = screen.getByRole('img')
      const outer = emoji.parentElement as HTMLElement

      expect(outer.className).toContain('h-8')
      expect(outer.className).toContain('w-8')
      expect(outer.className).not.toContain('w-10')
      expect(outer.className).not.toContain('h-10')
      expect(outer.className).toContain('origin-center')

      expect(emoji.className).toContain('w-full')
      expect(emoji.className).toContain('h-full')
      expect(emoji.className).toContain('text-2xl')
      expect(emoji.className).not.toContain('text-3xl')
    })
  })

  describe('Navigation, AsideNav, ShikiHeader, and Snippet under LazyMotion strict', () => {
    it('renders Header Navigation and Dashboard AsideNav with active spring pills without errors', () => {
      mockPathname.value = '/'
      const { unmount } = renderWithProviders(<Navigation platform="pc" />)
      const homeLink = screen.getByRole('link', { name: 'Home' })
      expect(homeLink).toHaveAttribute('aria-current', 'page')
      const githubLink = screen.getByRole('link', { name: 'GitHub' })
      expect(githubLink).not.toHaveAttribute('aria-current')
      unmount()

      mockPathname.value = '/dashboard/snippets'
      renderWithProviders(<AsideNav items={dashboardConfig.sidebarNavItems} />)
      const activeLinks = screen.getAllByRole('link', {
        name: 'Snippets',
        hidden: true
      })
      expect(activeLinks.length).toBe(2)
      for (const link of activeLinks) {
        expect(link).toHaveAttribute('aria-current', 'page')
      }
    })

    it('renders ShikiHeader cleanly without legacy 0.02s/borderRadius hacks and triggers callbacks', () => {
      const onCopy = vi.fn()

      const { container } = renderWithProviders(
        <ShikiHeader
          lang="typescript"
          onCopyClick={onCopy}
          lines={1}
          active
          copied={false}
        />
      )

      expect(screen.getByText('TypeScript')).toBeInTheDocument()
      const copyBtn = container.querySelector('[class*="copy-button"]')
      expect(copyBtn).toBeTruthy()
      fireEvent.click(copyBtn!)
      expect(onCopy).toHaveBeenCalledTimes(1)

      const src = fs.readFileSync(
        path.join(
          process.cwd(),
          'app/(app)/v/[cuid]/_components/shiki/Header.tsx'
        ),
        'utf8'
      )
      expect(src).not.toContain('0.02')
      expect(src).not.toContain("borderRadius: '100%'")
    })

    it('renders Dashboard Snippet card with stagger and without whileHover scale bounce', () => {
      const sampleSnippet: Paste = {
        id: 'snip_1',
        backend: null,
        codec: null,
        dictId: null,
        sha256: null,
        rawBytes: null,
        payload: null,
        filenames: [''],
        title: 'Hello World',
        description: 'Sample snippet',
        excerpt: 'console.log("hi")',
        content: 'console.log("hi")',
        type: PasteType.Normal,
        syntax: 'typescript',
        currentVersion: 1,
        poster: 'alice',
        userId: 'user_1',
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
        adminRemovedAt: null,
        languageStats: null,
        expiredAt: null
      }

      renderWithProviders(
        <Snippet locale="en" timeZone="UTC" snippet={sampleSnippet} index={2} />
      )

      expect(screen.getByText('Hello World')).toBeInTheDocument()
      expect(screen.getByText('TypeScript')).toBeInTheDocument()

      const src = fs.readFileSync(
        path.join(
          process.cwd(),
          'app/(app)/dashboard/snippets/_components/snippet.tsx'
        ),
        'utf8'
      )
      expect(src).not.toContain('scale: 1.03')
      expect(src).toContain('getStaggerDelay')
    })
  })
})
