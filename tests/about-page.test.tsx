// @vitest-environment jsdom

import { AboutView } from '@/app/(app)/about/_components/AboutView'
import { Provider } from '@/components/ui/provider'
import {
  DEFAULT_BLOG_URL,
  PESTO_GITHUB_URL,
  PESTO_ISSUES_URL,
  PESTO_TECH_STACK,
  resolveBlogUrl
} from '@/libs/about'
import enMessages from '@/messages/en.json'
import zhMessages from '@/messages/zh-CN.json'
import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { describe, expect, it } from 'vitest'

function renderAbout(
  locale: 'zh-CN' | 'en' = 'zh-CN',
  blogUrl = DEFAULT_BLOG_URL
) {
  const messages = locale === 'zh-CN' ? zhMessages : enMessages
  return render(
    <Provider forcedTheme="dark">
      <NextIntlClientProvider locale={locale} messages={messages}>
        <AboutView blogUrl={blogUrl} />
      </NextIntlClientProvider>
    </Provider>
  )
}

describe('resolveBlogUrl', () => {
  it('defaults to https://i.a632079.me when unset', () => {
    expect(resolveBlogUrl({})).toBe(DEFAULT_BLOG_URL)
  })

  it('prefers BLOG_URL over NEXT_PUBLIC_BLOG_URL and supports custom http(s) overrides', () => {
    expect(
      resolveBlogUrl({
        NEXT_PUBLIC_BLOG_URL: 'https://blog.example.com'
      })
    ).toBe('https://blog.example.com')

    expect(
      resolveBlogUrl({
        BLOG_URL: 'https://server-blog.example.com',
        NEXT_PUBLIC_BLOG_URL: 'https://public-blog.example.com'
      })
    ).toBe('https://server-blog.example.com')
  })

  it('falls back to default when configured with empty or unsafe URLs', () => {
    for (const invalid of [
      '',
      '   ',
      'javascript:alert(1)',
      'data:text/html,hi',
      'not-a-url'
    ]) {
      expect(resolveBlogUrl({ BLOG_URL: invalid })).toBe(DEFAULT_BLOG_URL)
      expect(resolveBlogUrl({ NEXT_PUBLIC_BLOG_URL: invalid })).toBe(
        DEFAULT_BLOG_URL
      )
    }
  })
})

describe('AboutView component', () => {
  it('renders localized zh-CN copy, blog CTA, capabilities, and open-source panel', () => {
    renderAbout('zh-CN')

    expect(
      screen.getByRole('heading', { level: 1, name: 'Pesto' })
    ).toBeInTheDocument()
    expect(
      screen.getByText('像罗勒青酱一样，把代码新鲜现拌、随手分享。')
    ).toBeInTheDocument()

    const blogLink = screen.getByRole('link', { name: '访问博客' })
    expect(blogLink).toHaveAttribute('href', DEFAULT_BLOG_URL)
    expect(blogLink).toHaveAttribute('target', '_blank')
    expect(blogLink).toHaveAttribute('rel', 'noopener noreferrer')

    const githubLink = screen.getByRole('link', { name: 'GitHub 仓库' })
    expect(githubLink).toHaveAttribute('href', PESTO_GITHUB_URL)
    expect(githubLink).toHaveAttribute('target', '_blank')
    expect(githubLink).toHaveAttribute('rel', 'noopener noreferrer')

    expect(screen.getByText('极简剪贴与多文件 Gist')).toBeInTheDocument()
    expect(screen.getByText('语法高亮与双栏 Diff')).toBeInTheDocument()
    expect(screen.getByText('按行评论与三层折叠')).toBeInTheDocument()
    expect(screen.getByText('Passkey 与多方式登录')).toBeInTheDocument()

    expect(screen.getByText('MIT')).toBeInTheDocument()
    for (const tech of PESTO_TECH_STACK) {
      expect(screen.getByText(tech)).toBeInTheDocument()
    }
    expect(screen.getByRole('link', { name: '反馈问题' })).toHaveAttribute(
      'href',
      PESTO_ISSUES_URL
    )
    expect(screen.getByRole('link', { name: '源码' })).toHaveAttribute(
      'href',
      PESTO_GITHUB_URL
    )
  })

  it('renders localized en copy and supports custom blog URL override', () => {
    const customBlog = 'https://notes.example.dev'
    renderAbout('en', customBlog)

    expect(
      screen.getByText(
        'Code snippets and multi-file Gists — freshly blended, served fast.'
      )
    ).toBeInTheDocument()

    const blogLink = screen.getByRole('link', { name: 'Visit Blog' })
    expect(blogLink).toHaveAttribute('href', customBlog)
    expect(blogLink).toHaveAttribute('target', '_blank')
    expect(blogLink).toHaveAttribute('rel', 'noopener noreferrer')

    expect(screen.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
      'href',
      PESTO_GITHUB_URL
    )
    expect(screen.getByText('Snippets & Multi-file Gists')).toBeInTheDocument()
    expect(screen.getByText('Syntax Highlighting & Diff')).toBeInTheDocument()
    expect(screen.getByText('Line Comments & Folding')).toBeInTheDocument()
    expect(screen.getByText('Passkey & Multi-Auth')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Issues' })).toHaveAttribute(
      'href',
      PESTO_ISSUES_URL
    )
  })

  it('handles basil hero mark click and respects prefers-reduced-motion', () => {
    renderAbout('zh-CN')

    const mark = screen.getByRole('button', { name: 'Pesto' })
    fireEvent.click(mark)
    expect(mark.querySelector('svg')).not.toBeNull()

    const cssPath = path.join(
      process.cwd(),
      'app',
      '(app)',
      'about',
      '_components',
      'BasilHeroMark.module.css'
    )
    const css = fs.readFileSync(cssPath, 'utf8')
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
  })
})
