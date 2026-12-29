import { noIndex } from '@/libs/metadata'
import { getCurrentSession } from '@/libs/dal/auth'
import { needsSetup } from '@/libs/dal/installation'
import { Box } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import Content from './_components/layouts/content'
import GoBackButton from './_components/layouts/go-back-button'
import Logo from './_components/layouts/logo'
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
  const session = await getCurrentSession()
  // A stale cookie from an earlier installation must not bounce setup home.
  if (session && !(await needsSetup())) {
    redirect('/')
  }
  return <>{children}</>
}

export default function AuthLayout(props: Props) {
  return (
    <Box className={styles['auth-layout']}>
      <GoBack />
      <Box className={styles.main}>
        <Logo className={styles.logo} emojiClassName={styles.inner} />
        <Content className={styles.container}>
          <Suspense>
            <AuthGuard>{props.children}</AuthGuard>
          </Suspense>
        </Content>
      </Box>
    </Box>
  )
}
