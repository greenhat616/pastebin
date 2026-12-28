'use client'
import { classNames } from '@/utils/helper'
import { AnimatePresence, motion } from 'framer-motion'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

type EmojiProps = {
  className?: string
  index: number
  setIndex: (index: number) => void
}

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

function Emoji(props: EmojiProps) {
  const { index, setIndex } = props
  const [isClient, setIsClient] = useState(false) // prevent SSR
  const pathname = usePathname()
  // random pick emoji while route change
  const [prevPathname, setPrevPathname] = useState(pathname)
  if (prevPathname !== pathname) {
    setPrevPathname(pathname)
    setIndex(Math.floor(Math.random() * emojis.length))
  }

  useEffect(() => {
    // prevent SSR
    setIsClient(true)
  }, [])

  if (!isClient) return null
  const [label, symbol] = emojis[index] ?? emojis[0]
  return (
    <span
      role="img"
      aria-label={label}
      className={classNames(
        'inline-flex items-center justify-center w-10 h-10 text-3xl leading-none select-none',
        props.className
      )}
    >
      {symbol}
    </span>
  )
}

export type AnimatedLogoProps = {
  className?: string
  emojiClassName?: string
}

export default function AnimatedLogo(props: AnimatedLogoProps) {
  const [index, setIndex] = useState(Math.floor(Math.random() * emojis.length))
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
        <Emoji
          className={props.emojiClassName}
          index={index}
          setIndex={setIndex}
        />
      </motion.div>
    </AnimatePresence>
  )
}
