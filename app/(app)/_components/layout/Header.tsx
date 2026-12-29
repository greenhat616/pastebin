'use client'

import { NotificationBell } from '@/components/notifications'
import AnimatedLogo from '@/components/animated-logo'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { ColorModeButton } from '@/components/ui/color-mode'
import {
  MenuContent,
  MenuItem,
  MenuItemGroup,
  MenuRoot,
  MenuSeparator,
  MenuTrigger
} from '@/components/ui/menu'
import { toaster } from '@/components/ui/toaster'
import { authClient } from '@/libs/auth/client'
import { Role } from '@/enums/user'
import type { HeaderSessionDTO } from '@/libs/dal/auth'
import { Link, usePathname, useRouter } from '@/libs/navigation'
import { classNames } from '@/utils/helper'
import { Box, chakra, Flex, IconButton, Text } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import {
  HiOutlineArrowRightOnRectangle,
  HiOutlineBars3,
  HiOutlineCog6Tooth,
  HiOutlineDocumentText,
  HiOutlineHome,
  HiOutlineShieldCheck,
  HiOutlineXMark
} from 'react-icons/hi2'
import styles from './Header.module.css'
import Navigation from './header/Navigation'

type Props = {
  adminEnabled?: boolean
  unread?: number
  className?: string
  session: HeaderSessionDTO | null
}

const ACCOUNT_MENU_ITEMS = [
  {
    value: 'overview',
    href: '/dashboard' as const,
    labelKey: 'app.nav.accounts.drop_down.overview',
    icon: HiOutlineHome
  },
  {
    value: 'snippets',
    href: '/dashboard/snippets' as const,
    labelKey: 'app.nav.accounts.drop_down.snippets',
    icon: HiOutlineDocumentText
  },
  {
    value: 'settings',
    href: '/dashboard/settings' as const,
    labelKey: 'app.nav.accounts.drop_down.settings',
    icon: HiOutlineCog6Tooth
  }
]

const ADMIN_MENU_ITEMS = [
  ...ACCOUNT_MENU_ITEMS,
  {
    value: 'admin',
    href: '/admin' as const,
    labelKey: 'app.nav.accounts.drop_down.admin',
    icon: HiOutlineShieldCheck
  }
]

export function Header(props: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const t = useTranslations()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const menuItems =
    props.adminEnabled && props.session?.user.role === Role.Admin
      ? ADMIN_MENU_ITEMS
      : ACCOUNT_MENU_ITEMS

  const handleSignInClick = () => {
    const params = new URLSearchParams({
      callbackUrl: window.location.href
    })
    router.push(`/auth/signin?${params.toString()}`)
  }

  const isMenuRouteActive = (href: string) =>
    href === '/dashboard'
      ? pathname === '/dashboard'
      : pathname === href || pathname.startsWith(`${href}/`)

  return (
    <nav className={classNames(styles.navbar, props.className)}>
      <Box className={styles['header-container']}>
        <Box className={styles.header}>
          <Box className={styles['hamburger-menu-container']}>
            <IconButton
              type="button"
              variant="ghost"
              colorPalette="gray"
              size="sm"
              rounded="lg"
              color="fg.muted"
              _hover={{ bg: 'bg.subtle', color: 'fg' }}
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen((open) => !open)}
            >
              {mobileMenuOpen ? (
                <HiOutlineXMark className="h-5 w-5" aria-hidden="true" />
              ) : (
                <HiOutlineBars3 className="h-5 w-5" aria-hidden="true" />
              )}
            </IconButton>
          </Box>

          <Box className={styles.main}>
            <AnimatedLogo
              className={classNames(styles.logo, 'h-8 w-8')}
              emojiClassName="text-2xl"
              renderLink={(logo, next) => (
                <Link href="/" className={styles.brand} onClick={next}>
                  {logo}
                  <span className={styles['brand-name']}>{t('app.name')}</span>
                </Link>
              )}
            />
            <Box className={styles['menu-container']}>
              <Box className={styles.menu}>
                <Navigation platform="pc" />
              </Box>
            </Box>
          </Box>

          <Box className={styles['info-panel']}>
            <ColorModeButton
              rounded="lg"
              color="fg.muted"
              _hover={{ bg: 'bg.subtle', color: 'fg' }}
            />
            {!props.session ? (
              <>
                <IconButton
                  type="button"
                  aria-label={t('app.nav.accounts.sign_in')}
                  colorPalette="teal"
                  variant="solid"
                  size="sm"
                  rounded="lg"
                  display={{ base: 'inline-flex', md: 'none' }}
                  onClick={handleSignInClick}
                >
                  <HiOutlineArrowRightOnRectangle
                    className="h-5 w-5"
                    aria-hidden="true"
                  />
                </IconButton>
                <Button
                  type="button"
                  colorPalette="teal"
                  variant="solid"
                  size="sm"
                  rounded="lg"
                  px="4"
                  display={{ base: 'none', md: 'inline-flex' }}
                  onClick={handleSignInClick}
                >
                  {t('app.nav.accounts.sign_in')}
                </Button>
              </>
            ) : (
              <>
                <NotificationBell unread={props.unread ?? 0} />

                <MenuRoot positioning={{ placement: 'bottom-end', gutter: 8 }}>
                  <MenuTrigger asChild>
                    <chakra.button
                      type="button"
                      aria-label={
                        props.session.user.name || props.session.user.email
                      }
                      display="inline-flex"
                      alignItems="center"
                      justifyContent="center"
                      p="0.5"
                      rounded="full"
                      borderWidth="2px"
                      borderColor="transparent"
                      transition="border-color 150ms ease"
                      _hover={{ borderColor: 'teal.solid' }}
                      _expanded={{ borderColor: 'teal.solid' }}
                      _focusVisible={{
                        outline: '2px solid',
                        outlineColor: 'teal.solid',
                        outlineOffset: '2px'
                      }}
                    >
                      <Avatar
                        size="sm"
                        colorPalette="teal"
                        variant="subtle"
                        src={props.session.user.avatarUrl}
                        name={
                          props.session.user.name || props.session.user.email
                        }
                      />
                    </chakra.button>
                  </MenuTrigger>

                  <MenuContent
                    w="240px"
                    p="1.5"
                    bg="bg.panel"
                    borderWidth="1px"
                    borderColor="border"
                    rounded="lg"
                    shadow="lg"
                    zIndex="popover"
                  >
                    <MenuItemGroup>
                      <Flex align="center" gap="2.5" px="2.5" py="2">
                        <Avatar
                          size="sm"
                          colorPalette="teal"
                          variant="subtle"
                          src={props.session.user.avatarUrl}
                          name={
                            props.session.user.name || props.session.user.email
                          }
                        />
                        <Box minW="0" flex="1">
                          <Text
                            fontSize="sm"
                            fontWeight="semibold"
                            color="fg"
                            lineClamp={1}
                          >
                            {props.session.user.name ||
                              props.session.user.email}
                          </Text>
                          <Text
                            fontSize="xs"
                            fontFamily="mono"
                            color="fg.muted"
                            lineClamp={1}
                          >
                            {props.session.user.email}
                          </Text>
                        </Box>
                      </Flex>
                    </MenuItemGroup>

                    <MenuSeparator my="1" borderColor="border" />

                    <MenuItemGroup>
                      {menuItems.map((item) => {
                        const Icon = item.icon
                        const active = isMenuRouteActive(item.href)
                        return (
                          <MenuItem
                            key={item.value}
                            value={item.value}
                            cursor="pointer"
                            rounded="md"
                            px="2.5"
                            py="2"
                            gap="2.5"
                            fontSize="sm"
                            fontWeight={active ? 'semibold' : 'medium'}
                            bg={active ? 'teal.subtle' : 'transparent'}
                            color={active ? 'teal.fg' : 'fg'}
                            _highlighted={{
                              bg: active ? 'teal.muted' : 'bg.subtle'
                            }}
                            onClick={() => router.push(item.href)}
                          >
                            <Icon className="h-4 w-4 shrink-0" aria-hidden />
                            <Text as="span" flex="1">
                              {t(item.labelKey)}
                            </Text>
                            {active && (
                              <Box
                                boxSize="1.5"
                                rounded="full"
                                bg="teal.solid"
                                aria-hidden="true"
                              />
                            )}
                          </MenuItem>
                        )
                      })}
                    </MenuItemGroup>

                    <MenuSeparator my="1" borderColor="border" />

                    <MenuItemGroup>
                      <MenuItem
                        value="sign-out"
                        cursor="pointer"
                        rounded="md"
                        px="2.5"
                        py="2"
                        gap="2.5"
                        fontSize="sm"
                        fontWeight="medium"
                        color="fg.error"
                        _highlighted={{ bg: 'bg.error', color: 'fg.error' }}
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
                        <HiOutlineArrowRightOnRectangle
                          className="h-4 w-4 shrink-0"
                          aria-hidden
                        />
                        <span>{t('app.nav.accounts.sign_out.label')}</span>
                      </MenuItem>
                    </MenuItemGroup>
                  </MenuContent>
                </MenuRoot>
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
