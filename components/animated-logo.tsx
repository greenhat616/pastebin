'use client'
import { classNames } from '@/utils/helper'
import { AnimatePresence, m } from 'motion/react'
import { usePathname } from 'next/navigation'
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { fluentEmojiPresets } from './fluent-emoji-presets'

const subscribeNoop = () => () => {}

function getEmojiIndexForPath(pathname: string): number {
  let hash = 0
  for (let i = 0; i < pathname.length; i++) {
    hash = (hash * 31 + pathname.charCodeAt(i)) >>> 0
  }
  return hash % fluentEmojiPresets.length
}

export type AnimatedLogoProps = {
  className?: string
  emojiClassName?: string
  renderLink?: (logo: ReactNode, next: () => void) => ReactNode
}

export default function AnimatedLogo(props: AnimatedLogoProps) {
  const pathname = usePathname() || '/'
  return <PathLogo key={pathname} {...props} pathname={pathname} />
}

function PathLogo(props: AnimatedLogoProps & { pathname: string }) {
  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  )
  const [index, setIndex] = useState(() => getEmojiIndexForPath(props.pathname))
  const next = () => setIndex((i) => (i + 1) % fluentEmojiPresets.length)
  const slug = fluentEmojiPresets[index]

  const hasExplicitSize = /\b(!?w-|!?h-|!?size-)/.test(props.className ?? '')
  const hasExplicitTextSize =
    /\b!?text-(xs|sm|base|lg|xl|[2-9]xl|\[[^\]]+\])/.test(
      props.emojiClassName ?? ''
    )

  const logo = (
    <AnimatePresence>
      <m.span
        key={index}
        initial={{ scale: 0 }}
        transition={{
          type: 'spring',
          stiffness: 260,
          damping: 20
        }}
        animate={{ scale: 1, rotate: 360 }}
        whileHover={{ scale: 1.2, rotate: 0 }}
        whileTap={{ scale: 0.8, rotate: -90 }}
        className={classNames(
          'inline-flex items-center justify-center shrink-0 origin-center',
          !hasExplicitSize && 'w-10 h-10',
          props.className
        )}
      >
        {isClient && (
          <span
            role="img"
            aria-label={slug}
            className={classNames(
              'inline-flex items-center justify-center w-full h-full leading-none select-none',
              !hasExplicitTextSize && 'text-3xl',
              props.emojiClassName
            )}
          >
            {/* Local SVGs need neither resizing nor Next's image loader. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/fluent-emoji/${slug}.svg`}
              alt=""
              width={32}
              height={32}
              className="size-[1em] shrink-0"
              draggable={false}
            />
          </span>
        )}
      </m.span>
    </AnimatePresence>
  )

  return props.renderLink ? (
    props.renderLink(logo, next)
  ) : (
    <button
      type="button"
      className="block mx-auto cursor-pointer"
      onClick={next}
    >
      {logo}
    </button>
  )
}
