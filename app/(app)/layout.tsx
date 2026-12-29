import { StyleRegistry } from '@/components/ui/style-registry'
import { getUnreadNotificationCount } from '@/libs/dal/notifications'
import { IntlClientProvider } from '@/components/server-provider'
import { getHeaderSessionDTO } from '@/libs/dal/auth'
import { redirectIfSetupRequired } from '@/libs/dal/installation'
import { pick } from 'lodash-es'
import { AbstractIntlMessages } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'
import { ReactNode, Suspense } from 'react'
import { Header } from './_components/layout/Header'
import { Footer } from './_components/layout/Footer'
import { getPublicDisplay } from '@/libs/dal/settings'
import Announcement, {
  DeferredAnnouncement
} from './_components/home/Announcement'
import { headers } from 'next/headers'
import { getLiveAnnouncement } from '@/libs/dal/announcements'
import { env } from '@/env.mjs'

async function SiteAnnouncement() {
  if ((await headers()).get('x-pesto-admin-view') === '1')
    return <DeferredAnnouncement />
  const announcement = await getLiveAnnouncement()
  return (
    announcement && (
      <Announcement
        title={announcement.title}
        description={announcement.content}
      />
    )
  )
}

type Props = {
  children: ReactNode
}

async function HeaderSection() {
  const [session, locale, messages] = await Promise.all([
    getHeaderSessionDTO(),
    getLocale(),
    getMessages()
  ])
  return (
    <IntlClientProvider
      locale={locale}
      messages={
        pick(
          messages,
          'app.name',
          'app.nav',
          'dashboard.notifications'
        ) as AbstractIntlMessages
      }
    >
      <Header
        session={session}
        adminEnabled={env.ADMIN_CONSOLE_ENABLED === 'true'}
        unread={session ? await getUnreadNotificationCount(session.user.id) : 0}
      />
    </IntlClientProvider>
  )
}

async function FooterSection() {
  const [locale, messages, { hitokotoApiUrl }] = await Promise.all([
    getLocale(),
    getMessages(),
    getPublicDisplay()
  ])

  return (
    <IntlClientProvider
      locale={locale}
      messages={
        pick(messages, 'app.name', 'app.footer') as AbstractIntlMessages
      }
    >
      <Footer hitokotoApiUrl={hitokotoApiUrl} />
    </IntlClientProvider>
  )
}

export default async function AppLayout({ children }: Props) {
  await redirectIfSetupRequired()
  return (
    <StyleRegistry>
      <div className="min-h-screen flex flex-col bg-background text-foreground">
        <Suspense
          fallback={
            <nav className="sticky top-0 z-40 h-16 border-b border-border bg-card/85 backdrop-blur-md" />
          }
        >
          <HeaderSection />
        </Suspense>
        <main className="flex-1">
          <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
            <Suspense>
              <SiteAnnouncement />
            </Suspense>
            <Suspense>{children}</Suspense>
          </div>
        </main>
        <Suspense
          fallback={
            <footer className="border-t border-border/60 py-5">
              <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 text-xs text-muted-foreground sm:px-6 lg:px-8">
                <span>Pesto</span>
                <a
                  href="https://github.com/greenhat616/pesto"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="transition-colors hover:text-foreground"
                >
                  GitHub
                </a>
              </div>
            </footer>
          }
        >
          <FooterSection />
        </Suspense>
      </div>
    </StyleRegistry>
  )
}
