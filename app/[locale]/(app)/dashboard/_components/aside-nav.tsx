'use client'

import { Link, usePathname } from '@/libs/navigation'
import { SidebarNavItem } from '@/types'
import { Button, Flex, Stack, Text } from '@chakra-ui/react'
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
              size="sm"
              rounded="full"
              flexShrink={0}
              gap="1.5"
              px="3.5"
              fontWeight={active ? 'semibold' : 'medium'}
              variant={active ? 'subtle' : 'ghost'}
              colorPalette={active ? 'teal' : 'gray'}
              color={active ? undefined : 'fg.muted'}
              _hover={active ? undefined : { bg: 'bg.subtle', color: 'fg' }}
              textDecoration="none"
            >
              <Link
                href={href as never}
                aria-current={active ? 'page' : undefined}
              >
                {item.icon}
                <Text as="span">{label}</Text>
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
              justifyContent="flex-start"
              w="full"
              h="10"
              px="3"
              gap="2.5"
              rounded="lg"
              fontSize="sm"
              fontWeight={active ? 'semibold' : 'medium'}
              variant={active ? 'subtle' : 'ghost'}
              colorPalette={active ? 'teal' : 'gray'}
              color={active ? undefined : 'fg.muted'}
              _hover={active ? undefined : { bg: 'bg.subtle', color: 'fg' }}
              textDecoration="none"
            >
              <Link
                href={href as never}
                aria-current={active ? 'page' : undefined}
              >
                {item.icon}
                <Text as="span">{label}</Text>
              </Link>
            </Button>
          )
        })}
      </Stack>
    </>
  )
}
