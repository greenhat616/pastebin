'use client'
import { Box, Flex, Input, Stack, Text, Textarea } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import Announcement from '../../_components/home/Announcement'
import type { NoticeFields } from './commands'

export function NoticeForm({
  value,
  onChange,
  existing
}: {
  value: NoticeFields
  onChange: (fields: NoticeFields) => void
  existing: boolean
}) {
  const t = useTranslations('admin.edit')
  return (
    <Stack gap="4" fontSize="sm">
      <Stack as="label" gap="1.5">
        {t('title')}
        <Input
          maxLength={120}
          value={value.title}
          onChange={(e) => onChange({ ...value, title: e.target.value })}
        />
      </Stack>
      <Stack as="label" gap="1.5">
        {t('content')}
        <Textarea
          rows={4}
          maxLength={3000}
          value={value.content}
          onChange={(e) => onChange({ ...value, content: e.target.value })}
        />
      </Stack>
      <Flex as="label" gap="2" align="center">
        <input
          type="checkbox"
          className="accent-teal-600"
          checked={value.pinned}
          onChange={(e) => onChange({ ...value, pinned: e.target.checked })}
        />
        {t('pinned')}
      </Flex>
      {existing && (
        <>
          <Stack as="label" gap="1.5">
            {t('starts')}
            <Input
              type="datetime-local"
              value={value.start}
              onChange={(e) => onChange({ ...value, start: e.target.value })}
            />
          </Stack>
          <Stack as="label" gap="1.5">
            {t('ends')}
            <Input
              type="datetime-local"
              value={value.end}
              onChange={(e) => onChange({ ...value, end: e.target.value })}
            />
          </Stack>
          <Text fontSize="xs" color="fg.muted">
            {t('schedule')}
          </Text>
        </>
      )}
      <Box borderTopWidth="1px" pt="4">
        <Text color="fg.muted" mb="2" fontWeight="medium">
          {t('preview')}
        </Text>
        <Announcement
          preview
          closable={false}
          title={value.title || t('title')}
          description={value.content || t('content')}
        />
      </Box>
    </Stack>
  )
}
