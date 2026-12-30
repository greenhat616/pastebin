'use client'
import { MOTION_SPRING } from '@/libs/motion'
import { Link, usePathname } from '@/libs/navigation'
import { Box, Button, Grid } from '@chakra-ui/react'
import { m } from 'motion/react'
import {
  LuLayoutDashboard,
  LuUsers,
  LuFiles,
  LuMessagesSquare,
  LuMegaphone,
  LuServer
} from 'react-icons/lu'

const items = {
  overview: LuLayoutDashboard,
  users: LuUsers,
  pastes: LuFiles,
  comments: LuMessagesSquare,
  announcements: LuMegaphone,
  system: LuServer
}

export function AdminNavigation({
  labels
}: {
  labels: Record<keyof typeof items, string>
}) {
  const pathname = usePathname()
  return (
    <Grid
      as="nav"
      aria-label={labels.overview}
      templateColumns={{ base: 'repeat(3,minmax(0,1fr))', md: '1fr' }}
      gap="1"
    >
      {(Object.keys(items) as (keyof typeof items)[]).map((key) => {
        const href = key === 'overview' ? '/admin' : '/admin/' + key
        const active =
          pathname === href ||
          (key === 'system' && pathname.startsWith(href + '/'))
        const Icon = items[key]
        return (
          <Button
            key={key}
            asChild
            position="relative"
            variant="ghost"
            rounded="lg"
            colorPalette="teal"
            color={active ? 'teal.fg' : 'fg.muted'}
            fontWeight={active ? 'semibold' : 'medium'}
            fontSize={{ base: 'xs', md: 'sm' }}
            justifyContent={{ base: 'center', md: 'start' }}
            px={{ base: '1', md: '3' }}
            gap={{ base: '1.5', md: '3' }}
          >
            <Link aria-current={active ? 'page' : undefined} href={href}>
              {active && (
                <m.span
                  layoutId="admin-nav-pill"
                  aria-hidden
                  transition={MOTION_SPRING}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: 'var(--chakra-radii-lg)',
                    backgroundColor: 'var(--chakra-colors-teal-subtle)'
                  }}
                />
              )}
              <Box as="span" position="relative">
                <Icon aria-hidden size={16} />
              </Box>
              <Box as="span" position="relative">
                {labels[key]}
              </Box>
            </Link>
          </Button>
        )
      })}
    </Grid>
  )
}
