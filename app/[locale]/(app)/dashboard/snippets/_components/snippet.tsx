'use client'

import { Tag } from '@/components/ui/tag'
import { PasteType } from '@/enums/paste'
import { type Paste } from '@/generated/prisma/client'
import { getStaggerDelay, MOTION_ENTER, MOTION_SPRING } from '@/libs/motion'
import { Link } from '@/libs/navigation'
import { getDisplayNameByLanguageID } from '@/libs/shiki/languages'
import { formatPasteType, formatRelativeTime } from '@/utils/formatter'
import { Card, Flex } from '@chakra-ui/react'
import { m } from 'motion/react'

export type SnippetProps = {
  locale: string
  timeZone: string
  snippet: Paste
  index?: number
}

export default function Snippet({ locale, snippet, index = 0 }: SnippetProps) {
  return (
    <m.div
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        ...MOTION_ENTER,
        delay: getStaggerDelay(index),
        layout: MOTION_SPRING
      }}
    >
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      <Link href={`/v/${snippet.id}` as any}>
        <Card.Root
          key={snippet.id}
          variant="outline"
          rounded="2xl"
          className="flex"
          transition="border-color 120ms cubic-bezier(0.2, 0, 0, 1), background-color 120ms cubic-bezier(0.2, 0, 0, 1)"
          _hover={{ borderColor: 'border.emphasized', bg: 'bg.subtle' }}
        >
          <Card.Header>
            <Flex>
              <h2 className="font-medium text-lg flex-1">
                {snippet.title || 'Untitled Snippet'}
              </h2>
              <div className="flex gap-2">
                <Tag>{formatPasteType(snippet.type as PasteType)}</Tag>
                {(snippet.type as PasteType) === PasteType.Normal && (
                  <Tag>
                    {getDisplayNameByLanguageID(snippet.syntax || 'text')}
                  </Tag>
                )}
              </div>
            </Flex>
          </Card.Header>
          <Card.Body pt="0">
            <p className="text-sm font-italic">
              {snippet.description || 'No description provided.'}
            </p>
            <div className="flex gap-3 mt-5">
              <p className="truncate flex-1 text-sm">
                Posted on: {formatRelativeTime(snippet.createdAt, { locale })}
              </p>

              {!!snippet.expiredAt && (
                <Tag>
                  Expired {formatRelativeTime(snippet.expiredAt, { locale })}
                </Tag>
              )}
            </div>
          </Card.Body>
        </Card.Root>
      </Link>
    </m.div>
  )
}
