'use client'

import { toaster } from '@/components/ui/toaster'
import { classNames } from '@/utils/helper'
import { Box, Card } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import React, { useCallback, useMemo } from 'react'
import styles from './CodePreview.module.scss'
import ShikiHeader from './shiki/Header'
import LineNumbers from './shiki/LineNumbers'
import './shiki/shiki.scss'

type Props = {
  content: string
  language: string
  children?: React.ReactNode
}

const calcLineNumbersWidth = (lineCount: number) => {
  const lineNumbersWidth = (String(lineCount).length * 0.7 + 1.4).toFixed(2)
  return `${lineNumbersWidth}em`
}

export default function CodePreview(props: Props) {
  const { content, language } = props
  const t = useTranslations('code-preview')

  const lines = useMemo(() => content.split('\n').length, [content])

  const onCopyButtonClick = useCallback(
    async (e: MouseEvent | PointerEvent | TouchEvent) => {
      e.preventDefault()
      e.stopPropagation()
      try {
        await navigator.clipboard.writeText(content)
        toaster.create({
          title: t('feedback.copy.success.title'),
          description: t('feedback.copy.success.description'),
          type: 'success'
        })
      } catch (err) {
        toaster.create({
          title: t('feedback.copy.fail.title'),
          description: t('feedback.copy.fail.description', {
            error: err instanceof Error ? err.message : 'Unknown error'
          }),
          type: 'error'
        })
      }
    },
    [content, t]
  )

  const onShareButtonClick = useCallback(
    async (e: MouseEvent | PointerEvent | TouchEvent) => {
      e.preventDefault()
      e.stopPropagation()
      try {
        await navigator.clipboard.writeText(window.location.href)
        toaster.create({
          title: t('feedback.share.success.title'),
          description: t('feedback.share.success.description'),
          type: 'success'
        })
      } catch (err) {
        toaster.create({
          title: t('feedback.share.fail.title'),
          description: t('feedback.share.fail.description', {
            error: err instanceof Error ? err.message : 'Unknown error'
          }),
          type: 'error'
        })
      }
    },
    [t]
  )

  return (
    <Card.Root variant="outline" p={0} rounded="3xl" overflow="hidden">
      <Card.Body p={0}>
        <Box
          className={classNames(styles['code-preview'], 'code-preview')}
          as="div"
          style={{
            // eslint-disable-next-line @typescript-eslint/ban-ts-comment
            // @ts-ignore ts(2322)
            '--line-numbers-width': calcLineNumbersWidth(lines || 1)
          }}
        >
          <LineNumbers lines={lines} />
          <Box as="div" className={styles['shiki-container']}>
            <ShikiHeader
              lang={language}
              onCopyClick={onCopyButtonClick}
              onShareClick={onShareButtonClick}
            />
            <Box as="div" className={styles.content}>
              {props.children}
            </Box>
          </Box>
        </Box>
      </Card.Body>
    </Card.Root>
  )
}
