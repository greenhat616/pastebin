import NavigationLink from '@/components/navigation-link'
import { IntlClientProvider } from '@/components/server-provider'
import { getEnabledOAuthProviders } from '@/libs/auth/oauth'
import { providers } from '@/libs/auth/providers'
import { Grid, GridItem, Link, Stack, Text } from '@chakra-ui/react'
import { pick } from 'lodash-es'
import { Metadata } from 'next'
import {
  useLocale,
  useMessages,
  useTranslations,
  type AbstractIntlMessages
} from 'next-intl'
import { getTranslations } from 'next-intl/server'
import Credentials from './_components/Credentials'
import OAuthProvider from './_components/OAuthProvider'
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale })

  return {
    title: `${t('auth.signin.title')} - ${t('app.name')}`
  }
}

function SignInPageIntlProviders({ children }: { children: React.ReactNode }) {
  const messages = useMessages()
  const locale = useLocale()
  return (
    <IntlClientProvider
      messages={pick(messages, 'auth.signin') as AbstractIntlMessages}
      locale={locale}
    >
      {children}
    </IntlClientProvider>
  )
}

function PageInner({
  children,
  searchParams
}: {
  children?: React.ReactNode
  searchParams: string
}) {
  const t = useTranslations()

  return (
    <>
      <Grid gap={4} templateColumns="repeat(2, 1fr)">
        <GridItem>
          <Text fontSize="sm">
            <Link
              as={NavigationLink}
              href="/auth/password/reset"
              className="!hover:underline"
            >
              {t('auth.signin.forgot')}
            </Link>
          </Text>
        </GridItem>
        <GridItem>
          <Text fontSize="sm" textAlign="right">
            <Link
              as={NavigationLink}
              href={`/auth/signup${searchParams}`}
              className="!hover:underline"
            >
              {t('auth.signin.signup')}
            </Link>
          </Text>
        </GridItem>
      </Grid>
      {children}
    </>
  )
}

type Props = {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function SignInPage(props: Props) {
  const resolvedSearchParams = await props.searchParams
  const urlSearchParams = new URLSearchParams()
  for (const [key, value] of Object.entries(resolvedSearchParams)) {
    if (typeof value === 'string') {
      urlSearchParams.set(key, value)
    } else if (Array.isArray(value)) {
      for (const item of value) {
        urlSearchParams.append(key, item)
      }
    }
  }
  const queryString = urlSearchParams.toString()
  const searchParams = queryString ? `?${queryString}` : ''
  const enabledProviderSet = new Set(getEnabledOAuthProviders())
  const enabledProviders = providers.filter((provider) =>
    enabledProviderSet.has(provider.id)
  )
  return (
    <SignInPageIntlProviders>
      <Stack gap={4}>
        {/* Credentials Login */}
        <Credentials />
        <PageInner searchParams={searchParams}>
          {enabledProviders.length > 0 && (
            <OAuthProvider providers={enabledProviders} />
          )}
        </PageInner>
      </Stack>
    </SignInPageIntlProviders>
  )
}
