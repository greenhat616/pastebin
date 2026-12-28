'use client'
import AnimatedLogo from '@/components/animated-logo'
import { Avatar } from '@/components/ui/avatar'
import {
  MenuContent,
  MenuItem,
  MenuRoot,
  MenuTrigger
} from '@/components/ui/menu'
import { toaster } from '@/components/ui/toaster'
import { useRouter } from '@/libs/navigation'
import { classNames } from '@/utils/helper'
import { getUserAvatar } from '@/utils/user'
import { Box, Link } from '@chakra-ui/react'
import { type Session } from 'next-auth'
import { signOut } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import {
  HiOutlineArrowRightOnRectangle,
  HiOutlineBars3,
  HiOutlineBell,
  HiOutlineXMark
} from 'react-icons/hi2'
import styles from './Header.module.scss'
import Navigation from './header/Navigation'

type Props = {
  className?: string
  session: Partial<Session> | null
}

export function Header(props: Props) {
  const router = useRouter()
  const t = useTranslations()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  return (
    <nav className={classNames('bg-gray-800', props.className)}>
      <Box className={styles['header-container']}>
        <Box className={styles['header']}>
          <Box className={styles['hamburger-menu-container']}>
            {/* Mobile menu button */}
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
            <AnimatedLogo
              className={classNames(styles.logo, 'h-10 w-10')}
              emojiClassName="!w-10 !h-10"
            />
            <Box className={styles['menu-container']}>
              <Box className={styles.menu}>
                <Navigation platform="pc" />
              </Box>
            </Box>
          </Box>
          <Box className={styles['info-panel']}>
            {!props.session ? (
              <>
                <button
                  type="button"
                  className={classNames(styles['sign-in'], styles.icon)}
                  onClick={() => {
                    router.push({
                      pathname: '/auth/signin',
                      query: { callbackUrl: window.location.href }
                    })
                  }}
                >
                  <HiOutlineArrowRightOnRectangle
                    className="h-6 w-6"
                    aria-hidden="true"
                  />
                </button>
                <Link
                  onClick={() => {
                    router.push({
                      pathname: '/auth/signin',
                      query: { callbackUrl: window.location.href }
                    })
                  }}
                  className={classNames(styles['sign-in'], styles.text)}
                >
                  {t('app.nav.accounts.sign_in')}
                </Link>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={styles.notification}
                  onClick={() => {
                    router.push('/dashboard/notifications')
                  }}
                >
                  <HiOutlineBell className="h-6 w-6" aria-hidden="true" />
                </button>
                {/* Profile dropdown */}
                <Box className={styles.user}>
                  <MenuRoot positioning={{ placement: 'bottom-end' }}>
                    <MenuTrigger asChild>
                      <button type="button" className={styles.avatar}>
                        <Avatar
                          size="sm"
                          src={getUserAvatar(props.session as Session)}
                          name={props.session?.user?.name || undefined}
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
                        onClick={() =>
                          signOut().then(() => {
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
                            setTimeout(() => {
                              router.refresh()
                            }, 2000)
                          })
                        }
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
