'use client'

import { MOTION_MICRO } from '@/libs/motion'
import { getDisplayNameByLanguageID } from '@/libs/shiki/languages'
import { Box } from '@chakra-ui/react'
import { AnimatePresence, m } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import {
  HiOutlineCheck,
  HiOutlineClipboardDocument,
  HiOutlineShare
} from 'react-icons/hi2'
import styles from '../CodePreview.module.css'

type Props = {
  lang: string
  onCopyClick?: (e: MouseEvent | PointerEvent | TouchEvent) => void
  onShareClick?: (e: MouseEvent | PointerEvent | TouchEvent) => void
}

export default function ShikiHeader(props: Props) {
  const [copied, setCopied] = useState(false)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  return (
    <Box as="div" className={styles.header}>
      <Box as="span" className={styles['language-name']}>
        {getDisplayNameByLanguageID(props.lang)}
      </Box>
      <Box as="div" className={styles['actions-group']}>
        <m.div
          className={styles['share-button']}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          transition={MOTION_MICRO}
          onClick={(e) => {
            if (props.onShareClick) props.onShareClick(e.nativeEvent)
          }}
        >
          <HiOutlineShare className="h-7 w-7" />
        </m.div>
        <m.div
          className={styles['copy-button']}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          transition={MOTION_MICRO}
          onClick={(e) => {
            setCopied(true)
            if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
            copyTimerRef.current = setTimeout(() => setCopied(false), 1800)
            if (props.onCopyClick) props.onCopyClick(e.nativeEvent)
          }}
        >
          <AnimatePresence mode="wait" initial={false}>
            <m.span
              key={copied ? 'copied' : 'copy'}
              className="inline-flex items-center justify-center"
              initial={{ opacity: 0, scale: 0.75 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.75 }}
              transition={MOTION_MICRO}
            >
              {copied ? (
                <HiOutlineCheck className="h-7 w-7" />
              ) : (
                <HiOutlineClipboardDocument className="h-7 w-7" />
              )}
            </m.span>
          </AnimatePresence>
        </m.div>
      </Box>
    </Box>
  )
}
