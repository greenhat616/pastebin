'use client'

import { MOTION_MICRO } from '@/libs/motion'
import { getDisplayNameByLanguageID } from '@/libs/shiki/languages'
import { Box, Button, Flex, Text, useMediaQuery } from '@chakra-ui/react'
import { m } from 'motion/react'
import { useTranslations } from 'next-intl'
import { HiOutlineClipboardDocument, HiOutlineCheck } from 'react-icons/hi2'
import styles from '../CodePreview.module.css'

type Props = {
  lang: string
  filename?: string
  rawHref?: string
  lines: number
  toggle?: React.ReactNode
  copied: boolean
  active: boolean
  onCopyClick: () => void
}

export default function ShikiHeader({
  lang,
  filename,
  rawHref,
  lines,
  active,
  toggle,
  copied,
  onCopyClick
}: Props) {
  const t = useTranslations('code-preview')
  const [hover] = useMediaQuery(['(hover: hover) and (pointer: fine)'], {
    fallback: [false]
  })
  const show = !hover || active || copied
  return (
    <Flex
      align="center"
      gap="2"
      minH="40px"
      px="3"
      py="1.5"
      borderBottomWidth="1px"
      bg="bg.subtle"
      color="fg.muted"
      fontSize="xs"
    >
      <Text
        fontWeight="medium"
        fontFamily="mono"
        fontSize="13px"
        me="auto"
        truncate
        title={filename}
      >
        {filename || getDisplayNameByLanguageID(lang)}
      </Text>
      {toggle}
      <Box
        display="grid"
        alignItems="center"
        justifyItems="center"
        flexShrink="0"
      >
        <m.span
          style={{ gridArea: '1 / 1', pointerEvents: 'none' }}
          initial={false}
          animate={{ opacity: show ? 0 : 1 }}
          transition={MOTION_MICRO}
        >
          {t('lines', { count: lines })}
        </m.span>
        <m.div
          style={{ gridArea: '1 / 1', pointerEvents: show ? 'auto' : 'none' }}
          initial={false}
          animate={{ opacity: show ? 1 : 0, y: show ? 0 : 2 }}
          transition={MOTION_MICRO}
        >
          <Button
            type="button"
            className={styles['copy-button']}
            size="xs"
            h="6"
            px="2"
            variant="outline"
            colorPalette="teal"
            bg="bg.panel"
            onClick={onCopyClick}
          >
            {copied ? <HiOutlineCheck /> : <HiOutlineClipboardDocument />}
            {t(copied ? 'actions.copied' : 'actions.copy')}
          </Button>
        </m.div>
      </Box>
      {rawHref && (
        <Button
          asChild
          variant="ghost"
          size="xs"
          fontFamily="mono"
          h="6"
          px="2"
          color="fg.muted"
        >
          <a href={rawHref} target="_blank" rel="noopener noreferrer">
            {t('actions.raw')}
          </a>
        </Button>
      )}
    </Flex>
  )
}
