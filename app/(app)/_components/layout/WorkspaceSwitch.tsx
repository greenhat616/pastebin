import { Link } from '@/libs/navigation'
import { Flex, Button } from '@chakra-ui/react'
import { getTranslations } from 'next-intl/server'

export async function WorkspaceSwitch({ admin }: { admin: boolean }) {
  const t = await getTranslations('admin')
  return (
    <Flex
      bg="bg.muted"
      rounded="xl"
      p="1"
      gap="1"
      mb="4"
      as="nav"
      aria-label={t('workspace')}
    >
      {(['dashboard', 'admin'] as const).map((key) => {
        const active = admin === (key === 'admin')
        return (
          <Button
            key={key}
            asChild
            size="sm"
            variant="ghost"
            flex="1"
            px="1"
            rounded="lg"
            colorPalette="teal"
            fontSize="xs"
            bg={active ? 'bg.panel' : 'transparent'}
            shadow={active ? 'xs' : 'none'}
            color={active ? 'teal.fg' : 'fg.muted'}
          >
            <Link
              href={key === 'admin' ? '/admin' : '/dashboard'}
              aria-current={active ? 'true' : undefined}
            >
              {t(key)}
            </Link>
          </Button>
        )
      })}
    </Flex>
  )
}
