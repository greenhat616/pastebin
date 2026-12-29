import { PasteType } from '@/enums/paste'
import { isPasteVisible } from '@/libs/prisma/visibility'
import {
  getDisplayNameByLanguageID,
  isSupportedShikiLanguage
} from '@/libs/shiki/languages'
import type messages from '@/messages/en.json'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

type Page = Exclude<keyof typeof messages.metadata, 'paste' | 'admin'>

export async function adminMetadata(
  section: keyof typeof messages.metadata.admin
): Promise<Metadata> {
  const t = await getTranslations('metadata.admin')
  return {
    ...noIndex,
    title: t(`${section}.title`),
    description: t(`${section}.description`)
  }
}

export const noIndex = { robots: { index: false } } satisfies Metadata
export const brandSuffix = (brand: string) => ' · ' + brand

export async function pageMetadata(page: Page): Promise<Metadata> {
  const t = await getTranslations()
  const title = t(`metadata.${page}.title`)
  const description = t(`metadata.${page}.description`)
  const fullTitle = title + brandSuffix(t('app.name'))

  if (page === 'notFound') {
    return { ...noIndex, title: { absolute: fullTitle }, description }
  }
  if (page === 'home' || page === 'about') {
    const card = { title: fullTitle, description }
    return {
      title,
      description,
      openGraph: {
        ...card,
        type: 'website',
        url: page === 'home' ? '/' : '/about'
      },
      twitter: { ...card, card: 'summary' }
    }
  }
  return { title, description, ...(page === 'gist' && noIndex) }
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

function truncate(value: string, limit: number) {
  const parts = Array.from(segmenter.segment(value), (part) => part.segment)
  return parts.length > limit ? parts.slice(0, limit - 1).join('') + '…' : value
}

function clean(value: string | null | undefined) {
  return (value ?? '')
    .replace(/\s+/gu, ' ')
    .replace(/[\p{Cc}\p{Bidi_Control}]/gu, '')
    .trim()
}

function detailTitle(name: string, qualifier: string, brand: string) {
  // Avoid duplicating the brand and preserve literal replacement tokens such as $&.
  const suffix = brandSuffix(brand)
  while (name.endsWith(suffix) || name.endsWith(' - ' + brand)) {
    name = name.slice(0, -suffix.length)
  }
  if (name === brand && !qualifier) return brand
  const tail = qualifier + suffix
  return truncate(name, 60 - Array.from(segmenter.segment(tail)).length) + tail
}

// Keep metadata independent of the body, highlighted HTML, author and discussions.
type PasteMetadataInput = {
  id: string
  title: string | null
  description: string | null
  type: number
  currentVersion: number
  syntax: string
  files: readonly { filename?: string }[]
  expiredAt: Date | null
  deletedAt: Date | null
}

export async function pasteMetadata(
  paste: PasteMetadataInput | null
): Promise<Metadata> {
  const t = await getTranslations()
  if (!paste?.files.length || !isPasteVisible(paste)) {
    return pageMetadata('notFound')
  }

  const count = paste.files.length
  const gist =
    paste.type === PasteType.Gist || paste.currentVersion > 1 || count > 1
  const language =
    paste.syntax !== 'text' && isSupportedShikiLanguage(paste.syntax)
      ? getDisplayNameByLanguageID(paste.syntax)
      : null
  let name = clean(paste.title)
  let qualifier = ''
  if (!name) {
    const shortId = '#' + paste.id.slice(0, 8)
    if (gist) {
      name = clean(paste.files[0].filename) || 'Gist ' + shortId
      if (count > 1) qualifier = t('metadata.paste.fileCount', { count })
    } else {
      name = language ?? t('metadata.paste.textLabel')
      qualifier = ' ' + shortId
    }
  }

  const description =
    clean(paste.description) ||
    (gist
      ? t('metadata.paste.gist', { count })
      : language
        ? t('metadata.paste.snippet', { language })
        : t('metadata.paste.text'))

  return {
    ...noIndex,
    title: { absolute: detailTitle(name, qualifier, t('app.name')) },
    description: truncate(description, 160)
  }
}
