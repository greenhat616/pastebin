import AnimatedLogo from '@/components/animated-logo'
import { noIndex } from '@/libs/metadata'
import { getCurrentActiveUser } from '@/libs/dal/auth'
import { sanitizeCallbackUrl } from '@/utils/url'
import { headers } from 'next/headers'
import { Box } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import Content from './_components/layouts/content'
import GoBackButton from './_components/layouts/go-back-button'
import styles from './layout.module.css'

export const metadata = noIndex

type Props = {
  children: React.ReactNode
}

function GoBack() {
  const t = useTranslations()

  return (
    <GoBackButton className={styles['go-back-button']} rounded="xl" size="sm">
      {t('auth.buttons.back')}
    </GoBackButton>
  )
}

async function AuthGuard({ children }: { children: React.ReactNode }) {
  if (await getCurrentActiveUser()) {
    const callback = sanitizeCallbackUrl(
      (await headers()).get('x-pesto-callback')
    )
    redirect(callback.startsWith('/auth/') ? '/' : callback)
  }
  return <>{children}</>
}

export default function AuthLayout(props: Props) {
  return (
    <Box className={styles['auth-layout']}>
      <GoBack />
      <Box className={styles.main}>
        <AnimatedLogo className={styles.logo} emojiClassName={styles.inner} />
        <Content className={styles.container}>
          <Suspense>
            <AuthGuard>{props.children}</AuthGuard>
          </Suspense>
        </Content>
      </Box>
    </Box>
  )
}
