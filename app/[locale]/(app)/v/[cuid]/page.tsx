import { Avatar } from '@/components/ui/avatar'
import {
  getVisibleRenderedPaste,
  type CachedRenderedPaste
} from '@/libs/dal/paste'
import { formatDateTime, formatRelativeTime } from '@/utils/formatter'
import { Flex, Text } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { getLocale, getTimeZone } from 'next-intl/server'
import { notFound } from 'next/navigation'
import CodePreview from './_components/CodePreview'
import CodePreviewIntlProvider from './_components/CodePreviewIntlProvider'

type Props = {
  params: Promise<{ cuid: string }>
}

function PosterInfo({
  data,
  timeZone,
  locale
}: {
  data: CachedRenderedPaste
  timeZone: string
  locale: string
}) {
  const t = useTranslations()

  return (
    <Flex
      className="mt-3 mb-5 justify-center md:justify-start items-center"
      gap={5}
    >
      <Avatar
        size="lg"
        name={data.poster}
        src={data.authorAvatarUrl}
        draggable={false}
      />
      <Flex className="flex-1" direction="column">
        <Text fontSize="2xl" className="font-bold">
          {data.poster}
        </Text>
        <Text fontSize="sm">
          {t('code-preview.info.posted_at', {
            time: formatDateTime(data.createdAt, {
              timeZone,
              locale
            })
          })}
        </Text>
        <Text fontSize="sm">
          {t('code-preview.info.expiration', {
            expiration: data.expiredAt
              ? formatRelativeTime(data.expiredAt, { locale })
              : t('code-preview.info.expiration_never')
          })}
        </Text>
      </Flex>
    </Flex>
  )
}

export default async function View(props: Props) {
  const [{ cuid }, locale] = await Promise.all([props.params, getLocale()])
  const timeZone = await getTimeZone({ locale })
  const data = await getVisibleRenderedPaste(cuid)
  if (!data) notFound()

  return (
    <div>
      <PosterInfo data={data} locale={locale} timeZone={timeZone} />
      <CodePreviewIntlProvider>
        <CodePreview content={data.rawContent} language={data.syntax}>
          <div
            dangerouslySetInnerHTML={{
              __html: data.renderedHtml
            }}
          />
        </CodePreview>
      </CodePreviewIntlProvider>
    </div>
  )
}
