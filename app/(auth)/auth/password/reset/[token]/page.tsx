import { pageMetadata } from '@/libs/metadata'
import { IntlClientProvider } from '@/components/server-provider'
import { Stack } from '@chakra-ui/react'
import { pick } from 'lodash-es'
import type { AbstractIntlMessages } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'
import { PasswordResetForm } from './_components/form'

type Props = {
  params: Promise<{
    token: string
  }>
}

export function generateMetadata() {
  return pageMetadata('reset')
}

export default async function ResetPasswordPage(props: Props) {
  const [{ token }, locale, messages] = await Promise.all([
    props.params,
    getLocale(),
    getMessages()
  ])
  return (
    <IntlClientProvider
      locale={locale}
      messages={
        pick(messages, 'auth.reset_password', 'errors') as AbstractIntlMessages
      }
    >
      <Stack gap={4}>
        <PasswordResetForm token={token} />
      </Stack>
    </IntlClientProvider>
  )
}
