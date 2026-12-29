import { pageMetadata } from '@/libs/metadata'
import { IntlClientProvider } from '@/components/server-provider'
import { getEnabledOAuthProviders } from '@/libs/auth/oauth'
import { providers } from '@/libs/auth/providers'
import { needsSetup } from '@/libs/dal/installation'
import { Stack, Text } from '@chakra-ui/react'
import { pick } from 'lodash-es'
import { AbstractIntlMessages, useLocale, useMessages } from 'next-intl'
import { getTranslations } from 'next-intl/server'
import OAuthProvider from '../signin/_components/OAuthProvider'
import SignUpForm from './_components/form'

function SignUpIntlProvider({ children }: { children: React.ReactNode }) {
  const messages = useMessages()
  const locale = useLocale()

  return (
    <IntlClientProvider
      messages={
        pick(
          messages,
          'auth.signup.form',
          'errors',
          'auth.type',
          'auth.signin'
        ) as AbstractIntlMessages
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
  const t = await getTranslations('auth.signup')
  const setup = await needsSetup()
  const enabled = new Set(setup ? getEnabledOAuthProviders() : [])
  return (
    <SignUpIntlProvider>
      <Stack gap={4}>
        {setup && (
          <Text as="h1" fontWeight="semibold" textAlign="center">
            {t('firstAdmin')}
          </Text>
        )}
        <SignUpForm />
        {setup && (
          <OAuthProvider
            providers={providers.filter(({ id }) => enabled.has(id))}
          />
        )}
      </Stack>
    </SignUpIntlProvider>
  )
}
