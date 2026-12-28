'use client'
import AnimatedLogo from '@/components/animated-logo'
import { Avatar } from '@/components/ui/avatar'
import { ColorModeButton } from '@/components/ui/color-mode'
import {
  MenuContent,
  MenuItem,
  MenuRoot,
  MenuTrigger
} from '@/components/ui/menu'
import { toaster } from '@/components/ui/toaster'
import { authClient } from '@/libs/auth/client'
import type { HeaderSessionDTO } from '@/libs/dal/auth'
import { Link, useRouter } from '@/libs/navigation'
import { classNames } from '@/utils/helper'
import { Box } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import {
  HiOutlineArrowRightOnRectangle,
  HiOutlineBars3,
  HiOutlineBell,
  HiOutlineXMark
} from 'react-icons/hi2'
import styles from './Header.module.css'
import Navigation from './header/Navigation'

type Props = {
  className?: string
  session: HeaderSessionDTO | null
}

export function Header(props: Props) {
  const router = useRouter()
  const t = useTranslations()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const handleSignInClick = () => {
    router.push({
      pathname: '/auth/signin',
      query: { callbackUrl: window.location.href }
    })
  }

  return (
    <nav className={classNames(styles.navbar, props.className)}>
      <Box className={styles['header-container']}>
        <Box className={styles['header']}>
          <Box className={styles['hamburger-menu-container']}>
            <button
              type="button"
              className={styles['hamburger-menu']}
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen((open) => !open)}
            >
              {mobileMenuOpen ? (
                <HiOutlineXMark className={styles.icon} aria-hidden="true" />
              ) : (
                <HiOutlineBars3 className={styles.icon} aria-hidden="true" />
              )}
            </button>
          </Box>
          <Box className={styles.main}>
            <Link href={'/' as never} className={styles.brand}>
              <AnimatedLogo
                className={classNames(styles.logo, 'h-9 w-9')}
                emojiClassName="!w-9 !h-9 !text-2xl"
              />
              <span className={styles['brand-name']}>{t('app.name')}</span>
            </Link>
            <Box className={styles['menu-container']}>
              <Box className={styles.menu}>
                <Navigation platform="pc" />
              </Box>
            </Box>
          </Box>
          <Box className={styles['info-panel']}>
            <ColorModeButton />
            {!props.session ? (
              <>
                <button
                  type="button"
                  aria-label={t('app.nav.accounts.sign_in')}
                  className={classNames(styles['sign-in'], styles.icon)}
                  onClick={handleSignInClick}
                >
                  <HiOutlineArrowRightOnRectangle
                    className="h-5 w-5"
                    aria-hidden="true"
                  />
                </button>
                <button
                  type="button"
                  onClick={handleSignInClick}
                  className={classNames(styles['sign-in'], styles.text)}
                >
                  {t('app.nav.accounts.sign_in')}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  aria-label="Notifications"
                  className={styles.notification}
                  onClick={() => {
                    router.push('/dashboard/notifications')
                  }}
                >
                  <HiOutlineBell className="h-5 w-5" aria-hidden="true" />
                </button>
                <Box className={styles.user}>
                  <MenuRoot positioning={{ placement: 'bottom-end' }}>
                    <MenuTrigger asChild>
                      <button type="button" className={styles.avatar}>
                        <Avatar
                          size="sm"
                          src={props.session.user.avatarUrl}
                          name={props.session.user.name || undefined}
                        />
                      </button>
                    </MenuTrigger>
                    <MenuContent className={styles['dropdown-menu']}>
                      <MenuItem
                        value="overview"
                        className={styles.item}
                        onClick={() => router.push('/dashboard')}
                      >
                        {t('app.nav.accounts.drop_down.overview')}
                      </MenuItem>
                      <MenuItem
                        value="snippets"
                        className={styles.item}
                        onClick={() => router.push('/dashboard/snippets')}
                      >
                        {t('app.nav.accounts.drop_down.snippets')}
                      </MenuItem>
                      <MenuItem
                        value="settings"
                        className={styles.item}
                        onClick={() => router.push('/dashboard/settings')}
                      >
                        {t('app.nav.accounts.drop_down.settings')}
                      </MenuItem>
                      <MenuItem
                        value="sign-out"
                        className={classNames(styles.item, 'cursor-pointer')}
                        onClick={() => {
                          void authClient.signOut().then(() => {
                            toaster.create({
                              title: t(
                                'app.nav.accounts.sign_out.toast.success.title'
                              ),
                              description: t(
                                'app.nav.accounts.sign_out.toast.success.description'
                              ),
                              type: 'success',
                              duration: 3000
                            })
                            router.refresh()
                          })
                        }}
                      >
                        {t('app.nav.accounts.sign_out.label')}
                      </MenuItem>
                    </MenuContent>
                  </MenuRoot>
                </Box>
              </>
            )}
          </Box>
        </Box>
      </Box>

      {mobileMenuOpen && (
        <Box className={styles['mobile-hamburger-dropdown']}>
          <Box className={styles.menu}>
            <Navigation
              platform="mobile"
              onNavigate={() => setMobileMenuOpen(false)}
            />
          </Box>
        </Box>
      )}
    </nav>
  )
}
