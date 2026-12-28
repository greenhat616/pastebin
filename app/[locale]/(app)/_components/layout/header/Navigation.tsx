'use client'

import { MOTION_SPRING } from '@/libs/motion'
import { Link, usePathname } from '@/libs/navigation'
import { Button } from '@chakra-ui/react'
import { m } from 'motion/react'
import { useTranslations } from 'next-intl'
import { useMemo } from 'react'

const items = [
  { key: 'home', href: '/' },
  { key: 'about', href: '/about' },
  {
    key: 'github',
    href: 'https://github.com/greenhat616/pastebin'
  }
]

type Props = {
  className?: string
  platform?: 'pc' | 'mobile'
  onNavigate?: () => void
}

export default function Navigation(props: Props) {
  const { platform = 'pc', onNavigate, className } = props
  const pathname = usePathname()
  const t = useTranslations('app.nav.menu')

  const filteredItems = useMemo(() => {
    return items.map((item) => ({
      ...item,
      current: item.href === pathname
    }))
  }, [pathname])

  const isMobile = platform === 'mobile'

  return (
    <>
      {filteredItems.map((item) => {
        const isExternal = item.href.startsWith('http')
        const useAnimatedPill = !isMobile && !isExternal
        const buttonProps = {
          asChild: true,
          position: useAnimatedPill ? ('relative' as const) : undefined,
          size: 'sm' as const,
          rounded: 'lg',
          px: '3',
          fontWeight: item.current ? 'semibold' : 'medium',
          variant:
            item.current && !useAnimatedPill
              ? ('subtle' as const)
              : ('ghost' as const),
          colorPalette: item.current ? 'teal' : 'gray',
          color: item.current
            ? useAnimatedPill
              ? 'teal.fg'
              : undefined
            : 'fg.muted',
          _hover: item.current
            ? useAnimatedPill
              ? { bg: 'transparent' }
              : undefined
            : { bg: 'bg.subtle', color: 'fg' },
          textDecoration: 'none',
          w: isMobile ? 'full' : undefined,
          justifyContent: isMobile ? 'flex-start' : 'center',
          className
        }

        if (isExternal || isMobile) {
          return (
            <Button key={item.key} {...buttonProps}>
              <a
                href={item.href}
                aria-current={item.current ? 'page' : undefined}
                target={isExternal ? '_blank' : undefined}
                rel={isExternal ? 'noopener noreferrer' : undefined}
                onClick={onNavigate}
              >
                {t(item.key)}
              </a>
            </Button>
          )
        }

        return (
          <Button key={item.key} {...buttonProps}>
            <Link
              href={item.href as never}
              aria-current={item.current ? 'page' : undefined}
            >
              {item.current && (
                <m.span
                  layoutId="header-nav-pill"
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
              <span className="relative z-[1]">{t(item.key)}</span>
            </Link>
          </Button>
        )
      })}
    </>
  )
}
