import { PasteType } from '@/enums/paste'
import { getVisibleRawPasteById } from '@/libs/dal/paste'
import type { Content } from '@/libs/validation/paste'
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

  switch (result.type) {
    case PasteType.Gist: {
      const filename = req.nextUrl.searchParams.get('filename')
      const matched = filename
        ? contents.find((item) => item.filename === filename)
        : contents[0]
      if (!matched) return new Response('Not Found', { status: 404 })
      return new Response(matched.content, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8'
        }
      })
    }
    case PasteType.Normal: {
      const firstContent = contents[0]
      if (!firstContent) return new Response('Not Found', { status: 404 })
      return new Response(firstContent.content, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8'
        }
      })
    }
    default:
      return new Response(
        `Not Supported paste type. Maybe you want to view /v/${cuid}/raw?filename=example.txt`,
        { status: 400 }
      )
  }
}
