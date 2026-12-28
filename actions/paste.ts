'use server'

import { PasteType } from '@/enums/paste'
import { getCurrentSession, getCurrentUserAuthRecord } from '@/libs/dal/auth'
import client from '@/libs/prisma/client'
import { ActionError, publicActionClient } from '@/libs/safe-action'
import { codeToHTML } from '@/libs/shiki'
import {
  Content,
  CreateNormalSnippetFormSchema,
  RenderPastePreviewSchema
} from '@/libs/validation/paste'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'

export const renderPastePreviewAction = publicActionClient
  .metadata({ actionName: 'renderPastePreview' })
  .inputSchema(RenderPastePreviewSchema)
  .outputSchema(z.object({ html: z.string() }))
  .action(async ({ parsedInput }) => {
    const html = await codeToHTML(parsedInput.content, {
      lang: parsedInput.syntax
    })
    return { html }
  })

export const submitPasteNormalAction = publicActionClient
  .metadata({ actionName: 'submitPasteNormal' })
  .inputSchema(CreateNormalSnippetFormSchema)
  .outputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput }) => {
    const session = await getCurrentSession()
    let userId: string | null = null

    if (session?.user?.id) {
      const user = await getCurrentUserAuthRecord()
      if (!user || user.deletedAt) {
        throw new ActionError('UNAUTHORIZED', 'errors.unauthorized', {
          fallbackMessage: 'Authentication required.'
        })
      }
      if (user.isSuspend) {
        throw new ActionError('ACCOUNT_SUSPENDED', 'errors.account_suspended', {
          fallbackMessage: 'Your account has been suspended.'
        })
      }
      userId = user.id
    }

    const content: Content[] = [
      {
        type: PasteType.Normal,
        syntax: parsedInput.syntax,
        filename: '',
        content: parsedInput.content
      }
    ]

    const newPaste = await client.paste.create({
      data: {
        title: '',
        description: '',
        syntax: parsedInput.syntax,
        type: PasteType.Normal,
        content,
        poster: parsedInput.poster,
        userId,
        expiredAt:
          parsedInput.expiration === -1
            ? null
            : new Date(Date.now() + parsedInput.expiration * 1000)
      },
      select: {
        id: true
      }
    })

    if (parsedInput.redirect) {
      redirect(`/v/${newPaste.id}`)
    }

    revalidatePath('/dashboard/snippets')
    return { id: newPaste.id }
  })
