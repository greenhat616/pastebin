'use client'
import {
  DialogRoot,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogBody,
  DialogFooter
} from '@/components/ui/dialog'
import { toaster } from '@/components/ui/toaster'
import { authClient } from '@/libs/auth/client'
import { Box, Button, Flex, Input, Stack, Text } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { LuShieldAlert } from 'react-icons/lu'

export type Outcome = {
  error?: string
  verify?: boolean
  conflicts?: string[]
  message?: string
  warning?: boolean
}

export function OperationDialog({
  operation,
  ids,
  close,
  execute
}: {
  operation:
    | 'remove'
    | 'restore'
    | 'cleanup'
    | 'saveDisplay'
    | 'saveMail'
    | 'saveCaptcha'
  ids?: string[]
  close: () => void
  execute: (reason: string, requestId: string) => Promise<Outcome>
}) {
  const t = useTranslations('admin.ops')
  const edit = useTranslations('admin.edit')
  const [requestId] = useState(() => crypto.randomUUID())
  const [reason, setReason] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [issue, setIssue] = useState<Outcome>({})
  const [pending, start] = useTransition()
  const router = useRouter()
  const cleanup = operation === 'cleanup'
  function submit() {
    start(async () => {
      try {
        if (issue.verify) {
          const response = await authClient.signOut()
          if (response.error) throw new Error()
          router.replace(
            '/auth/signin?callbackUrl=' +
              encodeURIComponent(location.pathname + location.search)
          )
          return
        }
        const result = await execute(reason.trim(), requestId)
        if (result.error || result.verify || result.conflicts?.length) {
          setIssue(result)
          return
        }
        toaster.create({
          type: result.warning ? 'warning' : 'success',
          title: result.message ?? edit('saved')
        })
        close()
        router.refresh()
      } catch {
        if (issue.verify)
          toaster.create({ type: 'error', title: edit('signoutFailed') })
        else setIssue({ error: edit('failed') })
      }
    })
  }
  return (
    <DialogRoot
      open
      placement="center"
      role="alertdialog"
      onOpenChange={(d) => {
        if (!d.open && !pending) close()
      }}
    >
      <DialogContent mx="4" rounded="2xl" maxH="90dvh" overflowY="auto">
        <DialogHeader>
          <DialogTitle display="flex" alignItems="center" gap="2">
            <LuShieldAlert />
            {t(operation)}
          </DialogTitle>
        </DialogHeader>
        <DialogBody>
          <Stack gap="4" fontSize="sm">
            <Text>{t('impact.' + operation)}</Text>
            {ids && (
              <Box p="3" rounded="lg" bg="bg.muted">
                <Text fontWeight="medium" mb="1">
                  {t('chosen', { count: ids.length })}
                </Text>
                <Box
                  overflowY="auto"
                  maxH="32"
                  fontSize="xs"
                  color="fg.muted"
                  overflowWrap="anywhere"
                >
                  {ids.join(' · ')}
                </Box>
              </Box>
            )}
            {issue.verify ? (
              <Text color="fg.error" role="alert">
                {edit('verify')}
              </Text>
            ) : (
              <>
                <Stack as="label">
                  {edit('reason')}
                  <Input
                    value={reason}
                    placeholder={edit('placeholder')}
                    maxLength={300}
                    disabled={pending}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </Stack>
                {cleanup && (
                  <Flex as="label" gap="2" align="center" color="fg.error">
                    <input
                      type="checkbox"
                      checked={accepted}
                      onChange={(e) => setAccepted(e.target.checked)}
                    />
                    {t('acknowledge')}
                  </Flex>
                )}
                {issue.error && (
                  <Text role="alert" color="fg.error">
                    {issue.error}
                  </Text>
                )}
                {!!issue.conflicts?.length && (
                  <Text role="alert" color="fg.error" overflowWrap="anywhere">
                    {t('conflict')} {issue.conflicts.join(' · ')}
                  </Text>
                )}
              </>
            )}
          </Stack>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={pending}>
            {edit('cancel')}
          </Button>
          <Button
            loading={pending}
            colorPalette={
              issue.verify ||
              operation === 'restore' ||
              operation === 'saveDisplay' ||
              operation === 'saveMail' ||
              operation === 'saveCaptcha'
                ? 'teal'
                : 'red'
            }
            onClick={submit}
            disabled={
              !issue.verify &&
              (!reason.trim() || reason.includes('@') || (cleanup && !accepted))
            }
          >
            {issue.verify ? edit('signin') : edit('confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </DialogRoot>
  )
}
