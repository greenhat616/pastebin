import { IntlClientProvider } from '@/components/server-provider'
import { getCurrentSession } from '@/libs/dal/auth'
import { pick } from 'lodash-es'
import { type AbstractIntlMessages } from 'next-intl'
import { getLocale, getMessages, getTranslations } from 'next-intl/server'
import { Suspense } from 'react'
import Announcement from './_components/home/Announcement'
import { CreateSnippetForm } from './_components/home/form'

async function HomeContent() {
  const [session, locale, messages, t] = await Promise.all([
    getCurrentSession(),
    getLocale(),
    getMessages(),
    getTranslations('home')
  ])

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          {t('title')}
        </h1>
      </header>

      <Announcement />

      <IntlClientProvider
        locale={locale}
        messages={pick(messages, 'components', 'home') as AbstractIntlMessages}
      >
        <CreateSnippetForm
          nickname={session ? session.user.name || undefined : undefined}
        />
      </IntlClientProvider>
    </div>
  )
}

function HomeFallback() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="h-9 w-72 animate-pulse rounded-lg bg-muted" />
      <div className="h-[520px] w-full animate-pulse rounded-2xl border border-border bg-card" />
    </div>
  )
}

export default function Home() {
  return (
    <Suspense fallback={<HomeFallback />}>
      <HomeContent />
    </Suspense>
  )
}
