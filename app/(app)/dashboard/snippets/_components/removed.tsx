'use client'
import { deletePasteAction } from '@/actions/paste'
import {
  DialogRoot,
  DialogHeader,
  DialogTitle,
  DialogContent,
  DialogBody,
  DialogFooter
} from '@/components/ui/dialog'
import { toaster } from '@/components/ui/toaster'
import { Link, useRouter } from '@/libs/navigation'
import type { myRemovedPastes } from '@/libs/dal/removed'
import { Button, Flex, Stack, Text } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useState, useTransition } from 'react'

type Page = Awaited<ReturnType<typeof myRemovedPastes>>
export function Removed({ page }: { page: Page }) {
  const t = useTranslations('dashboard.waive')
  const router = useRouter()
  const [item, setItem] = useState<Page['items'][number] | null>(null)
  const [pending, start] = useTransition()
  function waive() {
    if (!item) return
    start(async () => {
      try {
        const result = await deletePasteAction(item)
        if (!result?.data) throw new Error()
        toaster.create({ title: t('done'), type: 'success' })
      } catch {
        toaster.create({ title: t('failed'), type: 'error' })
      }
      setItem(null)
      router.refresh()
    })
  }
  if (!page.items.length && !page.hasCursor) return null
  return (
    <Stack borderWidth="1px" rounded="xl" gap="3" p="4">
      <Text fontWeight="semibold">{t('heading')}</Text>
      {page.items.map((p) => (
        <Flex
          key={p.id}
          justify="space-between"
          align="center"
          gap="2"
          wrap="wrap"
        >
          <Text fontSize="sm" color="fg.muted" overflowWrap="anywhere">
            {p.id}
          </Text>
          <Button size="sm" variant="outline" onClick={() => setItem(p)}>
            {t('button')}
          </Button>
        </Flex>
      ))}
      <Flex gap="3">
        {page.hasCursor && <Link href="/dashboard/snippets">{t('first')}</Link>}
        {page.next && (
          <Link
            href={
              '/dashboard/snippets?removedAfter=' +
              encodeURIComponent(page.next)
            }
          >
            {t('next')}
          </Link>
        )}
      </Flex>
      <DialogRoot
        role="alertdialog"
        open={!!item}
        placement="center"
        onOpenChange={(e) => {
          if (!e.open && !pending) setItem(null)
        }}
      >
        <DialogContent mx="4">
          <DialogHeader>
            <DialogTitle>{t('button')}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <Text mb="3" overflowWrap="anywhere">
              {item?.id}
            </Text>
            {t('warning')}
          </DialogBody>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => setItem(null)}
            >
              {t('cancel')}
            </Button>
            <Button colorPalette="red" loading={pending} onClick={waive}>
              {t('confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </DialogRoot>
    </Stack>
  )
}
