'use client'
import { inspectRecord } from '@/actions/admin/governance'
import {
  DialogRoot,
  DialogHeader,
  DialogContent,
  DialogTitle,
  DialogBody,
  DialogFooter
} from '@/components/ui/dialog'
import {
  DrawerRoot,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerBody,
  DrawerFooter,
  DrawerBackdrop,
  DrawerCloseTrigger
} from '@/components/ui/drawer'
import { toaster } from '@/components/ui/toaster'
import { Role } from '@/enums/user'
import { authClient } from '@/libs/auth/client'
import type { Area } from '@/libs/dal/admin/console'
import type { Detail } from '@/libs/dal/admin/detail'
import { Box, Button, Flex, Input, Stack, Text } from '@chakra-ui/react'
import { useTranslations, useFormatter } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { LuChevronRight, LuPlus, LuShieldAlert } from 'react-icons/lu'
import { available, blank, localTime, submit, type Operation } from './commands'
import { NoticeForm } from './notice-form'

function Facts({ row }: { row: Detail }) {
  const t = useTranslations('admin.edit')
  const status = useTranslations('admin.status')
  const format = useFormatter()
  const facts = [[t('id'), row.id]]
  if (row.area === 'users') {
    facts.push(
      [t('name'), row.name ?? '—'],
      [t('email'), row.email],
      [
        t('role'),
        row.role === Role.Admin
          ? t('admin')
          : row.role === Role.User
            ? t('member')
            : status('unknown')
      ],
      [t('state'), row.suspended ? status('suspended') : status('active')],
      [
        t('registered'),
        format.dateTime(new Date(row.createdAt), { dateStyle: 'medium' })
      ]
    )
  }
  if (row.area === 'pastes' || row.area === 'comments') {
    facts.push(
      [t('author'), row.userId ?? '—'],
      [t('version'), String(row.version)]
    )
    if (row.area === 'comments')
      facts.push(
        [t('paste'), row.pasteId],
        [
          t('state'),
          status(row.deleted ? 'deleted' : row.hidden ? 'hidden' : 'active')
        ]
      )
    else
      facts.push([
        t('state'),
        status(
          row.expired
            ? 'expired'
            : row.removed
              ? 'removed'
              : row.deleted
                ? 'deleted'
                : 'active'
        )
      ])
  }
  return (
    <Stack gap="5">
      <Box as="dl" divideY="1px" borderWidth="1px" rounded="xl" px="4">
        {facts.map(([label, value]) => (
          <Flex
            key={label}
            justify="space-between"
            gap="4"
            py="3"
            fontSize="sm"
          >
            <Text as="dt" color="fg.muted" flexShrink={0}>
              {label}
            </Text>
            <Text
              as="dd"
              textAlign="right"
              overflowWrap="anywhere"
              fontWeight="medium"
            >
              {value}
            </Text>
          </Flex>
        ))}
      </Box>
      {row.area === 'comments' && row.excerpt && (
        <Box>
          <Text color="fg.muted" fontSize="xs" mb="2">
            {t('excerpt')}
          </Text>
          <Text
            bg="bg.subtle"
            whiteSpace="pre-wrap"
            overflowWrap="anywhere"
            p="4"
            rounded="lg"
            fontSize="sm"
          >
            {row.excerpt}
          </Text>
        </Box>
      )}
      {row.area === 'users' && !row.self && (
        <Text fontSize="sm" color="fg.muted">
          {t('security')}
        </Text>
      )}
    </Stack>
  )
}

const dangerous = new Set<Operation>([
  'erase',
  'suspend',
  'remove',
  'demote',
  'discard',
  'stop'
])
export function RecordEditor({ area, id }: { area: Area; id?: string }) {
  const t = useTranslations('admin.edit')
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const [row, setRow] = useState<Detail | null>(null)
  const [fields, setFields] = useState(blank)
  const [operation, setOperation] = useState<Operation | null>(null)
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [error, setError] = useState('')
  const [verify, setVerify] = useState(false)
  const [request, setRequest] = useState('')

  function show() {
    setFields(blank)
    setRow(null)
    setError('')
    setOperation(null)
    setOpen(true)
    if (!id) return
    start(async () => {
      try {
        const result = await inspectRecord({ area, id })
        const detail = result?.data
        if (!detail) {
          setError(result?.serverError?.message ?? t('failed'))
          return
        }
        setRow(detail)
        if (detail.area === 'announcements')
          setFields({
            title: detail.title,
            content: detail.content,
            pinned: detail.pinned,
            start: localTime(detail.startsAt),
            end: detail.startsAt ? localTime(detail.endsAt) : ''
          })
      } catch {
        setError(t('failed'))
      }
    })
  }
  function review(op: Operation) {
    setReason('')
    setConfirmed(false)
    setError('')
    setVerify(false)
    setRequest(crypto.randomUUID())
    setOperation(op)
  }
  function execute(op: Operation) {
    start(async () => {
      try {
        const result = await submit(row, op, fields, reason.trim(), request)
        if (result?.serverError) {
          const code = result.serverError.code
          setVerify(code === 'STEP_UP_REQUIRED' || code === 'UNAUTHORIZED')
          setError(
            code === 'STEP_UP_REQUIRED'
              ? t('verify')
              : result.serverError.message
          )
          return
        }
        if (!result?.data) {
          setError(t('invalid'))
          return
        }
        const delayed = result.data.pending
        toaster.create({
          title: t(delayed ? 'pending' : 'saved'),
          type: delayed ? 'warning' : 'success'
        })
        setOperation(null)
        setOpen(false)
        router.refresh()
      } catch {
        setError(t('failed'))
      }
    })
  }
  const options = available(row)
  const ready = !id || !!row
  return (
    <>
      <Button
        size="sm"
        variant={id ? 'ghost' : 'solid'}
        colorPalette="teal"
        onClick={show}
        disabled={pending}
      >
        {id ? (
          <>
            {t('details')}
            <LuChevronRight />
          </>
        ) : (
          <>
            <LuPlus />
            {t('new')}
          </>
        )}
      </Button>
      {open && (
        <DrawerRoot
          open
          placement="end"
          size={{ base: 'full', md: 'md' }}
          onOpenChange={(d) => {
            if (!pending && !operation) setOpen(d.open)
          }}
        >
          <DrawerBackdrop />
          <DrawerContent colorPalette="teal">
            <DrawerHeader borderBottomWidth="1px">
              <DrawerTitle>{t(id ? area : 'new')}</DrawerTitle>
              <DrawerCloseTrigger disabled={pending} />
            </DrawerHeader>
            <DrawerBody py="6">
              {!ready ? (
                <Text>{error || t('loading')}</Text>
              ) : (
                <Stack gap="5">
                  {area === 'announcements' ? (
                    <NoticeForm
                      existing={!!id}
                      value={fields}
                      onChange={setFields}
                    />
                  ) : (
                    row && <Facts row={row} />
                  )}
                  {!options.length && (
                    <Text fontSize="sm" color="fg.muted">
                      {t(
                        row?.area === 'users' && row.self ? 'self' : 'blocked'
                      )}
                    </Text>
                  )}
                </Stack>
              )}
            </DrawerBody>
            <DrawerFooter gap="2" flexWrap="wrap" borderTopWidth="1px">
              <Button
                variant="ghost"
                colorPalette="gray"
                disabled={pending}
                onClick={() => setOpen(false)}
              >
                {t('close')}
              </Button>
              {ready &&
                options.map((op) => (
                  <Button
                    key={op}
                    size="sm"
                    variant={dangerous.has(op) ? 'outline' : 'solid'}
                    colorPalette={dangerous.has(op) ? 'red' : 'teal'}
                    disabled={
                      pending ||
                      (['save', 'update', 'publish'].includes(op) &&
                        (!fields.title.trim() || !fields.content.trim()))
                    }
                    onClick={() => review(op)}
                  >
                    {t('label.' + op)}
                  </Button>
                ))}
            </DrawerFooter>
            {operation && (
              <DialogRoot
                open
                role="alertdialog"
                placement="center"
                onOpenChange={(d) => {
                  if (!pending && !d.open) setOperation(null)
                }}
              >
                <DialogContent
                  mx="4"
                  rounded="2xl"
                  maxH="90dvh"
                  overflowY="auto"
                >
                  <DialogHeader>
                    <DialogTitle display="flex" gap="2" alignItems="center">
                      <LuShieldAlert />
                      {t('label.' + operation)}
                    </DialogTitle>
                  </DialogHeader>
                  <DialogBody>
                    <Stack gap="4" fontSize="sm">
                      <Text
                        fontWeight="medium"
                        p="3"
                        bg="bg.muted"
                        rounded="lg"
                        overflowWrap="anywhere"
                      >
                        {row?.area === 'users' && row.name
                          ? row.name + ' · '
                          : null}
                        {id}
                        {area === 'announcements' && (
                          <>
                            {id ? ' · ' : null}
                            {row?.area === 'announcements' &&
                            (operation === 'stop' || operation === 'discard')
                              ? row.title
                              : fields.title}
                          </>
                        )}
                      </Text>
                      <Text>{t('impact.' + operation)}</Text>
                      {operation === 'publish' && (
                        <Text color="fg.muted">
                          {t('starts')}{' '}
                          {fields.start.replace('T', ' ') || t('now')}
                          <br />
                          {t('ends')} {fields.end.replace('T', ' ') || '—'}
                        </Text>
                      )}
                      {operation === 'resume' &&
                        row?.area === 'users' &&
                        row.role === Role.Admin && (
                          <Text color="fg.error">{t('restoreAdmin')}</Text>
                        )}
                      {verify ? (
                        <Text role="alert" color="fg.error">
                          {error}
                        </Text>
                      ) : (
                        <>
                          <Stack as="label" gap="1.5">
                            {t('reason')}
                            <Input
                              placeholder={t('placeholder')}
                              value={reason}
                              maxLength={300}
                              onChange={(e) => setReason(e.target.value)}
                              disabled={pending}
                            />
                          </Stack>
                          {operation === 'erase' && (
                            <Flex
                              as="label"
                              align="center"
                              color="fg.error"
                              gap="2"
                            >
                              <input
                                type="checkbox"
                                checked={confirmed}
                                onChange={(e) => setConfirmed(e.target.checked)}
                              />
                              {t('eraseCheck')}
                            </Flex>
                          )}
                          {error && (
                            <Text role="alert" color="fg.error">
                              {error}
                            </Text>
                          )}
                        </>
                      )}
                    </Stack>
                  </DialogBody>
                  <DialogFooter>
                    <Button
                      variant="outline"
                      disabled={pending}
                      onClick={() => setOperation(null)}
                    >
                      {t('cancel')}
                    </Button>
                    {verify ? (
                      <Button
                        colorPalette="teal"
                        loading={pending}
                        onClick={() =>
                          start(async () => {
                            const callback = location.pathname + location.search
                            try {
                              const response = await authClient.signOut()
                              if (response.error) throw new Error()
                              router.replace(
                                '/auth/signin?callbackUrl=' +
                                  encodeURIComponent(callback)
                              )
                            } catch {
                              toaster.create({
                                title: t('signoutFailed'),
                                type: 'error'
                              })
                            }
                          })
                        }
                      >
                        {t('signin')}
                      </Button>
                    ) : (
                      <Button
                        loading={pending}
                        disabled={
                          !reason.trim() ||
                          reason.includes('@') ||
                          (operation === 'erase' && !confirmed)
                        }
                        colorPalette={dangerous.has(operation) ? 'red' : 'teal'}
                        onClick={() => execute(operation)}
                      >
                        {t('confirm')}
                      </Button>
                    )}
                  </DialogFooter>
                </DialogContent>
              </DialogRoot>
            )}
          </DrawerContent>
        </DrawerRoot>
      )}
    </>
  )
}
