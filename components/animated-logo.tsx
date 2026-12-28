'use client'
import { classNames } from '@/utils/helper'
import { AnimatePresence, motion } from 'framer-motion'
import { usePathname } from 'next/navigation'
import { useSyncExternalStore } from 'react'

const emojis: ReadonlyArray<[string, string]> = [
  ['face-with-tears-of-joy', '😂'],
  ['grinning-squinting-face', '😆'],
  ['face-with-symbols-on-mouth', '🤬'],
  ['zany-face', '🤪'],
  ['woozy-face', '🥴'],
  ['beaming-face-with-smiling-eyes', '😁'],
  ['clown-face', '🤡'],
  ['exploding-head', '🤯'],
  ['face-with-diagonal-mouth', '🫤'],
  ['angry-face', '😠'],
  ['face-holding-back-tears', '🥹'],
  ['anxious-face-with-sweat', '😰'],
  ['downcast-face-with-sweat', '😓'],
  ['face-savoring-food', '😋'],
  ['grinning-face-with-big-eyes', '😃'],
  ['hot-face', '🥵'],
  ['loudly-crying-face', '😭'],
  ['lying-face', '🤥'],
  ['ghost', '👻'],
  ['grinning-face-with-sweat', '😅'],
  ['knocked-out-face', '😵'],
  ['face-with-raised-eyebrow', '🤨'],
  ['face-with-rolling-eyes', '🙄'],
  ['partying-face', '🥳'],
  ['smirking-face', '😏'],
  ['smiling-face-with-sunglasses', '😎']
]

const subscribeNoop = () => () => {}

function getEmojiIndexForPath(pathname: string): number {
  let hash = 0
  for (let i = 0; i < pathname.length; i++) {
    hash = (hash * 31 + pathname.charCodeAt(i)) >>> 0
  }
  return hash % emojis.length
}

export type AnimatedLogoProps = {
  className?: string
  emojiClassName?: string
}

export default function AnimatedLogo(props: AnimatedLogoProps) {
  const pathname = usePathname() || '/'
  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  )
  const index = getEmojiIndexForPath(pathname)
  const [label, symbol] = emojis[index] ?? emojis[0]

  return (
    <AnimatePresence>
      <motion.div
        key={index}
        initial={{ scale: 0 }}
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore no problem in operation, although type error appears.
        transition={{
          type: 'spring',
          stiffness: 260,
          damping: 20
        }}
        animate={{ scale: 1, rotate: 360 }}
        whileHover={{ scale: 1.2, rotate: 0 }}
        whileTap={{ scale: 0.8, rotate: -90 }}
        className={classNames('w-10 h-10', props.className)}
      >
        {isClient && (
          <span
            role="img"
            aria-label={label}
            className={classNames(
              'inline-flex items-center justify-center w-10 h-10 text-3xl leading-none select-none',
              props.emojiClassName
            )}
          >
            {symbol}
          </span>
        )}
      </motion.div>
    </AnimatePresence>
  )
}
