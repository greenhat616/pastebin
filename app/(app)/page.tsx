import { pageMetadata } from '@/libs/metadata'
import { IntlClientProvider } from '@/components/server-provider'
import { getCurrentSession } from '@/libs/dal/auth'
import { pick } from 'lodash-es'
import { type AbstractIntlMessages } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'
import { Suspense } from 'react'
import Announcement from './_components/home/Announcement'
import { CreateSnippetForm } from './_components/home/form'

async function HomeContent() {
  const [session, locale, messages] = await Promise.all([
    getCurrentSession(),
    getLocale(),
    getMessages()
  ])

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <Announcement />

      <IntlClientProvider
        locale={locale}
        messages={pick(messages, 'components', 'home') as AbstractIntlMessages}
      >
        <CreateSnippetForm
          nickname={session ? session.user.name || undefined : undefined}
          isAuthenticated={Boolean(session?.user?.id)}
        />
      </IntlClientProvider>
    </div>
  )
}

function HomeFallback() {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div className="h-[540px] w-full animate-pulse rounded-xl border border-border bg-card" />
    </div>
  )
}

export function generateMetadata() {
  return pageMetadata('home')
}

export default function Home() {
  return (
    <Suspense fallback={<HomeFallback />}>
      <HomeContent />
    </Suspense>
  )
}
