import { IntlClientProvider } from '@/components/server-provider'
import { Link } from '@/libs/navigation'
import { Button, Flex } from '@chakra-ui/react'
import { getLocale, getMessages, getTranslations } from 'next-intl/server'
import { pick } from 'lodash-es'
import type { ReactNode } from 'react'
import { Page } from '../_components/ui'

const routes = {
  status: '/admin/system',
  display: '/admin/system/display',
  mail: '/admin/system/mail',
  captcha: '/admin/system/captcha'
}

export async function SystemPage({
  active,
  children
}: {
  active: keyof typeof routes
  children: ReactNode
}) {
  const [locale, messages, t] = await Promise.all([
    getLocale(),
    getMessages(),
    getTranslations('admin')
  ])
  const { admin } = messages
  return (
    <IntlClientProvider
      locale={locale}
      messages={{
        admin: { ops: admin.ops, edit: admin.edit },
        ...(active === 'mail' && {
          errors: messages.errors,
          dashboard: {
            settings: pick(
              messages.dashboard.settings,
              'resendVerification',
              'verifySent',
              'verifyFailed',
              'verifyLimited'
            )
          }
        })
      }}
    >
      <Page section="system" asOf={new Date()}>
        <Flex
          as="nav"
          aria-label={t('nav.system')}
          gap="1"
          borderBottomWidth="1px"
          overflowX="auto"
        >
          {Object.entries(routes).map(([key, href]) => (
            <Button
              asChild
              key={key}
              size="sm"
              variant="ghost"
              rounded="none"
              borderBottomWidth="2px"
              px={{ base: '2', md: '4' }}
              color={active === key ? 'teal.fg' : 'fg.muted'}
              borderBottomColor={active === key ? 'teal.solid' : 'transparent'}
            >
              <Link
                href={href}
                prefetch={false}
                aria-current={active === key ? 'page' : undefined}
              >
                {t('tabs.' + key)}
              </Link>
            </Button>
          ))}
        </Flex>
        {children}
      </Page>
    </IntlClientProvider>
  )
}
