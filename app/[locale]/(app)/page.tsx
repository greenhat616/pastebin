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
      <header className="flex flex-col gap-2">
        <div className="inline-flex w-fit items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground shadow-xs">
          <span
            className="h-2 w-2 rounded-full bg-primary"
            aria-hidden="true"
          />
          <span>{t('badge')}</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          {t('title')}
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
          {t('subtitle')}
        </p>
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
      <div className="flex flex-col gap-3">
        <div className="h-6 w-28 animate-pulse rounded-full bg-muted" />
        <div className="h-9 w-72 animate-pulse rounded-lg bg-muted" />
        <div className="h-5 w-full max-w-xl animate-pulse rounded-lg bg-muted" />
      </div>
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
