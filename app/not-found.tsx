import { pageMetadata } from '@/libs/metadata'
import { getTranslations } from 'next-intl/server'

export function generateMetadata() {
  return pageMetadata('notFound')
}

export default async function NotFound() {
  const t = await getTranslations('metadata.notFound')
  return (
    <main className="flex min-h-screen items-center justify-center gap-5">
      <h1 className="border-r pr-5 text-2xl font-medium">404</h1>
      <p>{t('title')}</p>
    </main>
  )
}
