import { pageMetadata } from '@/libs/metadata'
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

function resetToken({ token }: Awaited<Props['searchParams']>) {
  return typeof token === 'string' && token.length > 0 ? token : undefined
}

export async function generateMetadata({ searchParams }: Props) {
  return pageMetadata(resetToken(await searchParams) ? 'reset' : 'forgot')
}

export default async function PasswordResetPage({ searchParams }: Props) {
  const [locale, messages, resolvedParams] = await Promise.all([
    getLocale(),
    getMessages(),
    searchParams
  ])
  const token = resetToken(resolvedParams)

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
