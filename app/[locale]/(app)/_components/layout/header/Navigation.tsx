'use client'

import { Link, usePathname } from '@/libs/navigation'
import { Button } from '@chakra-ui/react'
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
        const buttonProps = {
          asChild: true,
          size: 'sm' as const,
          rounded: 'lg',
          px: '3',
          fontWeight: item.current ? 'semibold' : 'medium',
          variant: item.current ? ('subtle' as const) : ('ghost' as const),
          colorPalette: item.current ? 'teal' : 'gray',
          color: item.current ? undefined : 'fg.muted',
          _hover: item.current ? undefined : { bg: 'bg.subtle', color: 'fg' },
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
              {t(item.key)}
            </Link>
          </Button>
        )
      })}
    </>
  )
}
