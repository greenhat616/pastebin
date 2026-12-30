'use client'
import { displaySchema, type DisplaySettings } from '@/libs/settings/schema'
import {
  retryCacheAction,
  runCleanupAction,
  saveDisplaySettingsAction
} from '@/actions/admin/operations'
import { toaster } from '@/components/ui/toaster'
import {
  Box,
  Button,
  Flex,
  Heading,
  Input,
  Stack,
  Text
} from '@chakra-ui/react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useState, useTransition } from 'react'
import { LuRefreshCw, LuTrash2 } from 'react-icons/lu'
import { OperationDialog, type Outcome } from '../_components/operation-dialog'

export function CleanupButton() {
  const [open, setOpen] = useState(false)
  const t = useTranslations('admin.ops')
  const edit = useTranslations('admin.edit')
  async function execute(reason: string, requestId: string): Promise<Outcome> {
    const result = await runCleanupAction({
      reason,
      requestId,
      confirmed: true
    })
    if (result?.serverError)
      return {
        error: result.serverError.message,
        verify: result.serverError.code === 'UNAUTHORIZED'
      }
    if (!result?.data) return { error: edit('invalid') }
    const { status, deleted, pending } = result.data
    return {
      message: [
        t(status === 'partial' ? 'partialLabel' : status),
        t('deleted') + ' ' + deleted,
        pending ? t('pending') : null
      ]
        .filter(Boolean)
        .join(' · '),
      warning: status !== 'finish' || pending
    }
  }
  return (
    <>
      <Button size="sm" colorPalette="teal" onClick={() => setOpen(true)}>
        <LuTrash2 />
        {t('cleanup')}
      </Button>
      {open && (
        <OperationDialog
          operation="cleanup"
          close={() => setOpen(false)}
          execute={execute}
        />
      )}
    </>
  )
}

export function RetryPanel({
  requests
}: {
  requests: { requestId: string; overdue: boolean }[] | null
}) {
  const t = useTranslations('admin.ops')
  const edit = useTranslations('admin.edit')
  const router = useRouter()
  const [manual, setManual] = useState(false)
  const [id, setId] = useState('')
  const [pending, start] = useTransition()
  function retry() {
    start(async () => {
      try {
        const result = await retryCacheAction({ requestId: id.trim() })
        if (!result?.data) {
          toaster.create({
            type: 'error',
            title: result?.serverError?.message ?? edit('invalid')
          })
          return
        }
        const { retried, pending } = result.data
        toaster.create({
          type: pending ? 'warning' : retried ? 'success' : 'info',
          title: pending
            ? t('pending')
            : retried
              ? t('retried', { count: retried })
              : t('unavailable')
        })
        setId('')
        setManual(false)
        router.refresh()
      } catch {
        toaster.create({ type: 'error', title: edit('failed') })
      }
    })
  }
  return (
    <Stack gap="3" p="5" bg="bg.panel" borderWidth="1px" rounded="xl">
      <Flex gap="3" wrap="wrap" align="center">
        <Heading as="h2" size="md">
          {t('refresh')}
        </Heading>
        {requests?.length === 0 && (
          <>
            <Text fontSize="sm" color="fg.muted">
              {t('empty')}
            </Text>
            <Button
              size="sm"
              ml="auto"
              variant="ghost"
              aria-expanded={manual}
              onClick={() => setManual(!manual)}
            >
              {t('retryManual')}
            </Button>
          </>
        )}
      </Flex>
      {(manual || requests?.length !== 0) && (
        <>
          <Text fontSize="sm" color="fg.muted">
            {t('retryHint')}
          </Text>
          {requests === null ? (
            <Text color="fg.warning" fontSize="sm">
              {t('scanFailed')}
            </Text>
          ) : requests.length ? (
            <Box maxH="28" overflowY="auto">
              {requests.map(({ requestId, overdue }) => (
                <Button
                  key={requestId}
                  size="xs"
                  variant="ghost"
                  colorPalette={overdue ? 'orange' : 'teal'}
                  whiteSpace="normal"
                  overflowWrap="anywhere"
                  height="auto"
                  py="2"
                  onClick={() => setId(requestId)}
                >
                  {overdue && t('overdue')} {requestId}
                </Button>
              ))}
            </Box>
          ) : null}
          <Flex wrap="wrap" gap="2">
            <Input
              flex="1"
              minW="44"
              aria-label={t('request')}
              placeholder={t('request')}
              value={id}
              maxLength={36}
              onChange={(e) => setId(e.target.value)}
            />
            <Button
              colorPalette="teal"
              variant="outline"
              disabled={id.trim().length !== 36}
              loading={pending}
              onClick={retry}
            >
              <LuRefreshCw />
              {t('retry')}
            </Button>
          </Flex>
        </>
      )}
    </Stack>
  )
}

export function DisplayPanel({
  value,
  version,
  editable,
  quotesAvailable
}: {
  value: DisplaySettings
  version: number
  editable: boolean
  quotesAvailable: boolean
}) {
  const t = useTranslations('admin.ops')
  const edit = useTranslations('admin.edit')
  const [url, setUrl] = useState(value.blogUrl ?? '')
  const [enabled, setEnabled] = useState(value.hitokotoEnabled)
  const [open, setOpen] = useState(false)
  const blogUrl = url.trim() || null
  const valid = displaySchema.shape.blogUrl.safeParse(blogUrl).success
  async function execute(reason: string, requestId: string): Promise<Outcome> {
    const result = await saveDisplaySettingsAction({
      reason,
      requestId,
      expectedVersion: version,
      display: { blogUrl, hitokotoEnabled: enabled }
    })
    if (result?.serverError)
      return {
        error: result.serverError.message,
        verify: result.serverError.code === 'UNAUTHORIZED'
      }
    if (!result?.data) return { error: edit('invalid') }
    return result.data.pending
      ? { message: edit('pending'), warning: true }
      : {}
  }
  return (
    <Stack gap="4" p="5" bg="bg.panel" borderWidth="1px" rounded="xl">
      <Heading as="h2" size="md">
        {t('display')}
      </Heading>
      <Stack as="label" fontSize="sm">
        {t('blogUrl')}
        <Input
          type="url"
          placeholder={t('defaultBlog')}
          maxLength={512}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          readOnly={!editable}
          aria-invalid={!valid}
        />
      </Stack>
      {!valid && (
        <Text color="fg.error" fontSize="sm" role="alert">
          {t('httpsOnly')}
        </Text>
      )}
      <Flex as="label" align="center" gap="2" fontSize="sm">
        <input
          type="checkbox"
          checked={enabled && quotesAvailable}
          disabled={!editable || !quotesAvailable}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        {t('hitokoto')}
      </Flex>
      {editable && (
        <Button
          size="sm"
          colorPalette="teal"
          alignSelf="start"
          disabled={
            !valid ||
            (blogUrl === value.blogUrl && enabled === value.hitokotoEnabled)
          }
          onClick={() => setOpen(true)}
        >
          {t('saveDisplay')}
        </Button>
      )}
      {open && (
        <OperationDialog
          operation="saveDisplay"
          close={() => setOpen(false)}
          execute={execute}
        />
      )}
    </Stack>
  )
}
