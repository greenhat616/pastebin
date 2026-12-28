'use client'

import { MOTION_SPRING } from '@/libs/motion'
import { Link, usePathname } from '@/libs/navigation'
import { SidebarNavItem } from '@/types'
import { Box, Button, Flex, Stack, Text } from '@chakra-ui/react'
import { m } from 'motion/react'
import { useTranslations } from 'next-intl'

function isItemActive(pathname: string, href: string) {
  if (href === '/dashboard') {
    return pathname === '/dashboard'
  }
  return pathname === href || pathname.startsWith(`${href}/`)
}

export default function AsideNav({ items }: { items: SidebarNavItem[] }) {
  const pathname = usePathname()
  const t = useTranslations('dashboard.nav')

  if (!items.length) return null

  return (
    <>
      {/* Mobile (< md) horizontal scrollable pill nav */}
      <Flex
        as="nav"
        aria-label="Dashboard navigation"
        display={{ base: 'flex', md: 'none' }}
        gap="1.5"
        overflowX="auto"
        pb="3"
        borderBottomWidth="1px"
        borderColor="border"
        css={{
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' }
        }}
      >
        {items.map((item) => {
          const href = item.disabled ? '/' : item.href || '/'
          const active = isItemActive(pathname, href)
          const label = item.key ? t(item.key) : item.title

          return (
            <Button
              key={item.key || item.title}
              asChild
              position="relative"
              size="sm"
              rounded="full"
              flexShrink={0}
              gap="1.5"
              px="3.5"
              fontWeight={active ? 'semibold' : 'medium'}
              variant="ghost"
              colorPalette={active ? 'teal' : 'gray'}
              color={active ? 'teal.fg' : 'fg.muted'}
              _hover={
                active
                  ? { bg: 'transparent' }
                  : { bg: 'bg.subtle', color: 'fg' }
              }
              textDecoration="none"
            >
              <Link
                href={href as never}
                aria-current={active ? 'page' : undefined}
              >
                {active && (
                  <m.span
                    layoutId="dashboard-mobile-nav-pill"
                    aria-hidden="true"
                    transition={MOTION_SPRING}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: 'var(--chakra-radii-full)',
                      backgroundColor: 'var(--chakra-colors-teal-subtle)',
                      pointerEvents: 'none'
                    }}
                  />
                )}
                <Box
                  as="span"
                  position="relative"
                  zIndex={1}
                  display="inline-flex"
                  alignItems="center"
                >
                  {item.icon}
                </Box>
                <Text as="span" position="relative" zIndex={1}>
                  {label}
                </Text>
              </Link>
            </Button>
          )
        })}
      </Flex>

      {/* Desktop (>= md) vertical sidebar */}
      <Stack
        as="nav"
        aria-label="Dashboard sidebar navigation"
        display={{ base: 'none', md: 'flex' }}
        w="216px"
        flexShrink={0}
        gap="1"
        position="sticky"
        top="20"
        alignSelf="flex-start"
      >
        {items.map((item) => {
          const href = item.disabled ? '/' : item.href || '/'
          const active = isItemActive(pathname, href)
          const label = item.key ? t(item.key) : item.title

          return (
            <Button
              key={item.key || item.title}
              asChild
              position="relative"
              justifyContent="flex-start"
              w="full"
              h="10"
              px="3"
              gap="2.5"
              rounded="lg"
              fontSize="sm"
              fontWeight={active ? 'semibold' : 'medium'}
              variant="ghost"
              colorPalette={active ? 'teal' : 'gray'}
              color={active ? 'teal.fg' : 'fg.muted'}
              _hover={
                active
                  ? { bg: 'transparent' }
                  : { bg: 'bg.subtle', color: 'fg' }
              }
              textDecoration="none"
            >
              <Link
                href={href as never}
                aria-current={active ? 'page' : undefined}
              >
                {active && (
                  <m.span
                    layoutId="dashboard-nav-pill"
                    aria-hidden="true"
                    transition={MOTION_SPRING}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: 'var(--chakra-radii-lg)',
                      backgroundColor: 'var(--chakra-colors-teal-subtle)',
                      pointerEvents: 'none'
                    }}
                  />
                )}
                <Box
                  as="span"
                  position="relative"
                  zIndex={1}
                  display="inline-flex"
                  alignItems="center"
                >
                  {item.icon}
                </Box>
                <Text as="span" position="relative" zIndex={1}>
                  {label}
                </Text>
              </Link>
            </Button>
          )
        })}
      </Stack>
    </>
  )
}
