import { PasteType } from '@/enums/paste'
import { adminMetadata, pageMetadata, pasteMetadata } from '@/libs/metadata'
import en from '@/messages/en.json'
import zh from '@/messages/zh-CN.json'
import { createTranslator } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'

const { getTranslations } = vi.hoisted(() => ({ getTranslations: vi.fn() }))
vi.mock('next-intl/server', () => ({ getTranslations }))

const paste = {
  id: 'cm123456abcdef',
  type: PasteType.Normal,
  title: '',
  description: null,
  syntax: 'typescript',
  currentVersion: 1,
  files: [{ filename: '', content: 'PRIVATE_BODY' }],
  expiredAt: null,
  deletedAt: null,
  excerpt: 'PRIVATE_EXCERPT',
  poster: 'PRIVATE_AUTHOR'
}

describe.each([
  ['en', en],
  ['zh-CN', zh]
] as const)('metadata in %s', (locale, messages) => {
  const chinese = locale === 'zh-CN'
  const t = createTranslator({ locale, messages })
  const gist = {
    ...paste,
    type: PasteType.Gist,
    files: [{ filename: 'index.ts' }]
  }
  const missing = {
    title: {
      absolute: chinese ? '找不到页面 · Pesto' : 'Page Not Found · Pesto'
    },
    description: chinese
      ? '此页面不存在或已不可用。'
      : 'This page does not exist or is no longer available.',
    robots: { index: false }
  }

  it('keeps all admin titles localized and unindexed', async () => {
    getTranslations.mockResolvedValue(
      createTranslator({ locale, messages, namespace: 'metadata.admin' })
    )
    for (const section of Object.keys(
      messages.metadata.admin
    ) as (keyof typeof en.metadata.admin)[]) {
      expect(await adminMetadata(section)).toEqual({
        ...messages.metadata.admin[section],
        robots: { index: false }
      })
    }
  })
  it('only generates social cards on the public landing pages', async () => {
    getTranslations.mockResolvedValue(t)
    for (const key of Object.keys(
      en.metadata
    ) as (keyof typeof en.metadata)[]) {
      if (key === 'paste' || key === 'admin') continue
      const m = await pageMetadata(key)
      const copy = messages.metadata[key]
      expect(m.description).toBe(copy.description)
      expect(copy.description).toBeTruthy()
      if (key === 'notFound') {
        expect(m).toEqual(missing)
        continue
      }
      expect(m.title).toBe(copy.title)
      expect(m.title).not.toContain('Pesto')
      if (key === 'home' || key === 'about') {
        const card = {
          title: copy.title + ' · Pesto',
          description: copy.description
        }
        expect(m.openGraph).toEqual({
          ...card,
          type: 'website',
          url: key === 'home' ? '/' : '/about'
        })
        expect(m.twitter).toEqual({ ...card, card: 'summary' })
      } else {
        expect(m.openGraph).toBeUndefined()
        expect(m.twitter).toBeUndefined()
      }
      if (key === 'gist') expect(m.robots).toEqual({ index: false })
    }
  })

  it('uses only safe fallback labels and localized descriptions', async () => {
    getTranslations.mockResolvedValue(t)
    const count = chinese ? '（共 3 个文件）' : ' (3 files)'
    const one = chinese
      ? '在 Pesto 上分享的 Gist，共 1 个文件。'
      : 'Gist with 1 file shared on Pesto.'
    const three = chinese
      ? '在 Pesto 上分享的 Gist，共 3 个文件。'
      : 'Gist with 3 files shared on Pesto.'
    const text = chinese
      ? '在 Pesto 上分享的纯文本。'
      : 'Plain text shared on Pesto.'
    const multi = {
      ...gist,
      files: [...gist.files, { filename: 'b' }, { filename: 'c' }]
    }
    for (const [input, name, description] of [
      [
        paste,
        'TypeScript #cm123456',
        chinese
          ? '在 Pesto 上分享的 TypeScript 代码片段。'
          : 'TypeScript snippet shared on Pesto.'
      ],
      ...['text', 'PRIVATE_UNKNOWN'].map(
        (syntax) =>
          [
            { ...paste, syntax, title: '  ', description: '\t' },
            (chinese ? '纯文本' : 'Text') + ' #cm123456',
            text
          ] as const
      ),
      [gist, 'index.ts', one],
      [{ ...paste, currentVersion: 2 }, 'Gist #cm123456', one],
      [multi, 'index.ts' + count, three],
      [
        { ...multi, files: [{ filename: '' }, ...gist.files, ...gist.files] },
        'Gist #cm123456' + count,
        three
      ],
      [{ ...multi, title: 'Retry queue' }, 'Retry queue', three],
      [
        {
          ...paste,
          title: 'a\u202e$&\n b · Pesto',
          description: ' Retry\nnow '
        },
        'a$& b',
        'Retry now'
      ]
    ] as const) {
      expect(await pasteMetadata(input)).toEqual({
        title: { absolute: name + ' · Pesto' },
        description,
        robots: { index: false }
      })
    }
  })

  it('checks visibility before inspecting custom labels', async () => {
    getTranslations.mockResolvedValue(t)
    const named = { ...paste, title: 'PRIVATE', description: 'PRIVATE' }
    for (const item of [
      null,
      { ...named, files: [] },
      { ...named, expiredAt: new Date(0) },
      { ...named, deletedAt: new Date() }
    ]) {
      expect(await pasteMetadata(item)).toEqual(missing)
    }
  })

  it('reserves room for qualifiers and never splits graphemes or repeats the brand', async () => {
    getTranslations.mockResolvedValue(t)
    const emoji = '👩🏽‍💻'
    for (const n of [159, 160, 161]) {
      const m = await pasteMetadata({
        ...paste,
        title: emoji.repeat(53),
        description: emoji.repeat(n)
      })
      expect(m.description).toBe(
        n === 161 ? emoji.repeat(159) + '…' : emoji.repeat(n)
      )
      expect(m.title).toEqual({ absolute: emoji.repeat(51) + '… · Pesto' })
    }
    const multi = await pasteMetadata({
      ...gist,
      files: [{ filename: emoji.repeat(90) }, ...gist.files]
    })
    const title = (multi.title as { absolute: string }).absolute
    expect(Array.from(new Intl.Segmenter().segment(title))).toHaveLength(60)
    expect(
      title.endsWith(
        chinese ? '…（共 2 个文件） · Pesto' : '… (2 files) · Pesto'
      )
    ).toBe(true)
    for (const name of ['Pesto', 'Pesto - Pesto', 'Pesto · Pesto · Pesto']) {
      expect((await pasteMetadata({ ...paste, title: name })).title).toEqual({
        absolute: 'Pesto'
      })
    }
  })
})
