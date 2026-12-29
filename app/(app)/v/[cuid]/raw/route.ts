import { PasteType } from '@/enums/paste'
import { getVisibleRawPasteById } from '@/libs/dal/paste'
import { FilenameSchema, type Content } from '@/libs/validation/paste'
import { NextRequest } from 'next/server'

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ cuid: string }> }
) {
  const { cuid } = await params
  if (!cuid) return new Response('Not Found', { status: 404 })
  const result = await getVisibleRawPasteById(cuid)
  if (!result) return new Response('Not Found', { status: 404 })

  const contents = (result.content as Array<Content>) ?? []

  if (result.type !== PasteType.Gist && result.type !== PasteType.Normal)
    return new Response('Unsupported type', { status: 400 })
  const name = req.nextUrl.searchParams.get('filename')
  const file =
    name === null
      ? contents[0]
      : FilenameSchema.safeParse(name).success
        ? contents.find((item) => item.filename === name)
        : undefined
  if (!file) return new Response('Not Found', { status: 404 })
  const filename = FilenameSchema.safeParse(file.filename).success
    ? file.filename
    : 'paste.txt'
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase()
  )
  return new Response(file.content, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': "inline; filename*=UTF-8''" + encoded
    }
  })
}
