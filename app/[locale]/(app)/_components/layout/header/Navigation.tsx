'use client'
import { Link, usePathname } from '@/libs/navigation'
import { classNames } from '@/utils/helper'
import { useTranslations } from 'next-intl'
import { useMemo } from 'react'
import styles from '../Header.module.scss'

const items = [
  { key: 'home', href: '/', current: true },
  { key: 'about', href: '/about', current: false },
  {
    key: 'github',
    href: 'https://github.com/greenhat616/pastebin',
    current: false
  }
]

type Props = {
  className?: string
  platform?: 'pc' | 'mobile'
  onNavigate?: () => void
}

export default function Navigation(props: Props) {
  const { platform = 'pc', onNavigate } = props
  const pathname = usePathname()
  const t = useTranslations('app.nav.menu')
  const filteredItems = useMemo(() => {
    return items.map((item) => {
      return {
        ...item,
        current: item.href === pathname
      }
    })
  }, [pathname])

  return (
    <>
      {filteredItems.map((item) => {
        const isExternal = item.href.startsWith('http')
        const itemClassName = classNames(
          item.current ? styles.active : '',
          styles.item,
          props.className
        )
        if (isExternal || platform === 'mobile') {
          return (
            <a
              key={item.key}
              href={item.href}
              className={itemClassName}
              aria-current={item.current ? 'page' : undefined}
              target={isExternal ? '_blank' : undefined}
              rel={isExternal ? 'noopener noreferrer' : undefined}
              onClick={onNavigate}
            >
              {t(item.key)}
            </a>
          )
        }
        return (
          <Link
            key={item.key}
            href={item.href as never}
            className={itemClassName}
            aria-current={item.current ? 'page' : undefined}
          >
            {t(item.key)}
          </Link>
        )
      })}
    </>
  )
}
