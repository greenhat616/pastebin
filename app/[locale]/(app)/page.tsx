import { IntlClientProvider } from '@/components/server-provider'
import { getCurrentSession } from '@/libs/dal/auth'
import { Flex } from '@chakra-ui/react'
import { pick } from 'lodash-es'
import { type AbstractIntlMessages } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'
import { Suspense } from 'react'
import Announcement from './_components/home/Announcement'
import { CreateSnippetForm } from './_components/home/form'

async function HomeSnippetSection() {
  const [session, locale, messages] = await Promise.all([
    getCurrentSession(),
    getLocale(),
    getMessages()
  ])
  return (
    <IntlClientProvider
      locale={locale}
      messages={pick(messages, 'components', 'home') as AbstractIntlMessages}
    >
      <CreateSnippetForm
        className="mt-4"
        nickname={session ? session.user.name || undefined : undefined}
      />
    </IntlClientProvider>
  )
}

export default function Home() {
  return (
    <Flex direction="column">
      <Announcement />
      <Suspense>
        <HomeSnippetSection />
      </Suspense>
    </Flex>
  )
}
