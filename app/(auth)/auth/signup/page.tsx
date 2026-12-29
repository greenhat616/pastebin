import { pageMetadata } from '@/libs/metadata'
import { IntlClientProvider } from '@/components/server-provider'
import { Stack } from '@chakra-ui/react'
import { pick } from 'lodash-es'
import { AbstractIntlMessages, useLocale, useMessages } from 'next-intl'
import SignUpForm from './_components/form'

function SignUpIntlProvider({ children }: { children: React.ReactNode }) {
  const messages = useMessages()
  const locale = useLocale()

  return (
    <IntlClientProvider
      messages={
        pick(messages, 'auth.signup.form', 'auth.type') as AbstractIntlMessages
      }
      locale={locale}
    >
      {children}
    </IntlClientProvider>
  )
}

export function generateMetadata() {
  return pageMetadata('signup')
}

export default async function SignUpPage() {
  return (
    <SignUpIntlProvider>
      <Stack gap={4}>
        <SignUpForm />
      </Stack>
    </SignUpIntlProvider>
  )
}
