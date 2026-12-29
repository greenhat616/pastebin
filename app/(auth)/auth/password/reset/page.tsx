import { IntlClientProvider } from '@/components/server-provider'
import { Stack } from '@chakra-ui/react'
import { pick } from 'lodash-es'
import type { AbstractIntlMessages } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'
import { PasswordResetForm } from './[token]/_components/form'
import { ApplyPasswordResetForm } from './_components/form'

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function PasswordResetPage({ searchParams }: Props) {
  const [locale, messages, resolvedParams] = await Promise.all([
    getLocale(),
    getMessages(),
    searchParams
  ])
  const tokenParam = resolvedParams.token
  const token =
    typeof tokenParam === 'string' && tokenParam.length > 0
      ? tokenParam
      : undefined

  return (
    <IntlClientProvider
      locale={locale}
      messages={
        pick(
          messages,
          'auth.forgot_password',
          'auth.reset_password',
          'errors'
        ) as AbstractIntlMessages
      }
    >
      <Stack gap={4}>
        {token ? (
          <PasswordResetForm token={token} />
        ) : (
          <ApplyPasswordResetForm />
        )}
      </Stack>
    </IntlClientProvider>
  )
}
