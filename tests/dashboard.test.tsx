// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { createTranslator } from 'next-intl'
import { expect, it, vi } from 'vitest'
import { Provider } from '@/components/ui/provider'
import Loading from '@/app/(app)/dashboard/snippets/loading'
import { languageStats } from '@/libs/paste-helpers'
import en from '@/messages/en.json'
import zh from '@/messages/zh-CN.json'

let locale = 'en'
vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace: 'dashboard.snippets') =>
    createTranslator({ locale, messages: locale === 'en' ? en : zh, namespace })
}))

it.each([
  ['zh-CN', zh],
  ['en', en]
] as const)(
  'uses the same %s heading and subtitle during loading',
  async (lang, messages) => {
    locale = lang
    const view = render(<Provider>{await Loading()}</Provider>)
    const { heading, subtitle } = messages.dashboard.snippets
    expect(screen.getByRole('heading', { name: heading })).toBeTruthy()
    expect(screen.getByText(subtitle)).toBeTruthy()
    view.unmount()
  }
)

it('counts each file including duplicates and handles legacy blank syntax', () => {
  expect(
    languageStats(
      [
        { syntax: 'json' },
        { syntax: 'text' },
        { syntax: 'json' },
        { syntax: '' }
      ],
      'text'
    )
  ).toEqual({ json: 2, text: 2 })
})
