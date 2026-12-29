'use client'

import { renewPasteAction } from '@/actions/renew'
import { toaster } from '@/components/ui/toaster'
import { Link } from '@/libs/navigation'
import { MOTION_MICRO } from '@/libs/motion'
import { Button, Flex, IconButton, Menu, Portal } from '@chakra-ui/react'
import { m } from 'motion/react'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'
import {
  HiOutlineChevronDown,
  HiOutlineLink,
  HiOutlinePlus
} from 'react-icons/hi2'

export function CreateButton() {
  const t = useTranslations('dashboard.overview')
  return (
    <Flex colorPalette="teal">
      <Button size="sm" roundedStart="lg" roundedEnd="0" asChild>
        <Link href="/">
          <HiOutlinePlus />
          {t('create')}
        </Link>
      </Button>
      <Menu.Root positioning={{ placement: 'bottom-end' }}>
        <Menu.Trigger asChild>
          <IconButton
            size="sm"
            roundedStart="0"
            roundedEnd="lg"
            borderStartWidth="1px"
            borderColor="blackAlpha.300"
            aria-label={t('choose')}
          >
            <HiOutlineChevronDown />
          </IconButton>
        </Menu.Trigger>
        <Portal>
          <Menu.Positioner>
            <Menu.Content minW="32">
              <Menu.Item value="simple" asChild>
                <Link href="/">{t('simple')}</Link>
              </Menu.Item>
              <Menu.Item value="gist" asChild>
                <Link href="/gist">Gist</Link>
              </Menu.Item>
            </Menu.Content>
          </Menu.Positioner>
        </Portal>
      </Menu.Root>
    </Flex>
  )
}

function RenewButton({ id, expires }: { id: string; expires: number }) {
  const t = useTranslations('dashboard.overview')
  const { execute, isPending } = useAction(renewPasteAction, {
    onSuccess() {
      toaster.create({ title: t('extended'), type: 'success' })
    },
    onError() {
      toaster.create({ title: t('failed'), type: 'error' })
    }
  })
  return (
    <Menu.Root positioning={{ placement: 'bottom-end' }}>
      <Menu.Trigger asChild>
        <Button
          size="xs"
          variant="subtle"
          colorPalette="teal"
          loading={isPending}
          rounded="lg"
        >
          {t('renew')}
          <HiOutlineChevronDown />
        </Button>
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content minW="36">
            {(['7', '30', 'forever'] as const).map((period) => (
              <Menu.Item
                key={period}
                value={period}
                onSelect={() =>
                  execute({
                    id,
                    expires: new Date(expires).toISOString(),
                    period
                  })
                }
              >
                {period === 'forever'
                  ? t('never')
                  : t('extend', { days: period })}
              </Menu.Item>
            ))}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  )
}

export function RowActions({
  id,
  expires,
  gist
}: {
  id: string
  expires: number | null
  gist: boolean
}) {
  const t = useTranslations('dashboard.overview')
  const href = '/v/' + id
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        new URL(href, window.location.origin).href
      )
      toaster.create({ title: t('copied'), type: 'success' })
    } catch {
      toaster.create({ title: t('failed'), type: 'error' })
    }
  }
  return (
    <Flex align="center" gap="2" flexShrink="0" wrap="wrap">
      {expires !== null && <RenewButton id={id} expires={expires} />}
      <m.div whileTap={{ scale: 0.97 }} transition={MOTION_MICRO}>
        <Button variant="outline" size="xs" rounded="lg" onClick={copy}>
          <HiOutlineLink />
          {t('copy')}
        </Button>
      </m.div>
      <Button asChild variant="ghost" size="xs" color="fg.muted">
        <Link href={gist ? href + '?tab=edit' : href}>
          {gist ? t('edit') : t('view')}
        </Link>
      </Button>
    </Flex>
  )
}
