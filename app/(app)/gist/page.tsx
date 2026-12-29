import { pageMetadata } from '@/libs/metadata'
import { IntlClientProvider } from '@/components/server-provider'
import { getCurrentActiveUser } from '@/libs/dal/auth'
import { pick } from 'lodash-es'
import { type AbstractIntlMessages } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { Publishing } from '../_components/home/publishing'
import { CreateSnippetForm } from '../_components/home/form'

async function GistWorkbenchContent() {
  const [viewer, locale, messages] = await Promise.all([
    getCurrentActiveUser(),
    getLocale(),
    getMessages()
  ])

  if (!viewer?.id) {
    redirect('/auth/signin?callbackUrl=/gist')
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <Publishing>
        <IntlClientProvider
          locale={locale}
          messages={
            pick(
              messages,
              'errors',
              'components',
              'home'
            ) as AbstractIntlMessages
          }
        >
          <CreateSnippetForm
            nickname={viewer.name || undefined}
            isAuthenticated
            initialMode="gist"
          />
        </IntlClientProvider>
      </Publishing>
    </div>
  )
}

function GistFallback() {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div className="h-[540px] w-full animate-pulse rounded-xl border border-border bg-card" />
    </div>
  )
}

export function generateMetadata() {
  return pageMetadata('gist')
}

export default function GistPage() {
  return (
    <Suspense fallback={<GistFallback />}>
      <GistWorkbenchContent />
    </Suspense>
  )
}
