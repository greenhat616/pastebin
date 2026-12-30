'use server'

import {
  headFields,
  pasteContentStore
} from '@/libs/storage/paste-content-store'
import { PasteType } from '@/enums/paste'
import { optionalPasteWriter } from '@/libs/dal/paste-writer'
import { withActiveWriter, withPublisher } from '@/libs/dal/write-session'
import type { Prisma } from '@/generated/prisma/client'
import { invalidatePasteCommentsCache } from '@/libs/comments/cache'
import { invalidatePasteCache, searchExtraFilenames } from '@/libs/dal/paste'
import { matchMultiFilePairs, type RevisionDiffTokensMap } from '@/libs/diff'
import {
  computeExcerpt,
  languageStats,
  normalizeDescription,
  normalizeTitle
} from '@/libs/paste-helpers'
import client from '@/libs/prisma/client'
import { visiblePasteWhere } from '@/libs/prisma/visibility'
import {
  ActionError,
  authActionClient,
  publicActionClient
} from '@/libs/safe-action'
import { defaultFilename } from '@/libs/shiki/languages'
import { codeToHTML, tokenizeCodeLines } from '@/libs/shiki'
import {
  CommitPasteRevisionSchema,
  Content,
  type GistBody,
  GetRevisionDiffTokensSchema,
  GistFilesSchema,
  MAX_FILENAME_LENGTH,
  CreateGistFormSchema,
  CreateNormalSnippetFormSchema,
  RenderPastePreviewSchema,
  RevertPasteRevisionSchema,
  RevisionDiffTokensResponseSchema,
  UpgradePasteToGistSchema
} from '@/libs/validation/paste'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import crypto from 'node:crypto'
import { z } from 'zod'

function gistFiles(input: GistBody, previous: Content[] = []): Content[] {
  // Older clients can only update the primary file. Validate the merged
  // snapshot too, so this route cannot exceed the aggregate limit.
  const files = input.files ?? [
    {
      id: previous[0]?.id,
      filename: previous[0]?.filename || defaultFilename(input.syntax),
      syntax: input.syntax,
      content: input.content
    },
    ...previous.slice(1)
  ]
  const reserved = new Set(files.map((file) => file.id))
  const snapshot = files.map((file) => {
    const match = previous.find((old) => old.filename === file.filename)?.id
    return {
      ...file,
      id:
        file.id ??
        (match && !reserved.has(match)
          ? match
          : crypto.randomBytes(12).toString('hex'))
    }
  })
  const result = GistFilesSchema.safeParse(snapshot)
  if (!result.success)
    throw new ActionError(
      'VALIDATION_FAILED',
      'components.code_form.feedback.validation_failed'
    )
  return result.data
}

function generateShortHash(seed: {
  pasteId?: string
  version: number
  title: string
  syntax: string
  content: string
}): string {
  return crypto
    .createHash('sha256')
    .update(
      `${seed.pasteId ?? 'new'}:${seed.version}:${seed.title}:${seed.syntax}:${seed.content}:${Date.now()}:${crypto.randomBytes(4).toString('hex')}`
    )
    .digest('hex')
    .slice(0, 6)
}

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
    const writer = await optionalPasteWriter()
    const userId = writer?.user.id ?? null

    const content: Content[] = [
      {
        type: PasteType.Normal,
        syntax: parsedInput.syntax,
        filename: '',
        content: parsedInput.content
      }
    ]

    const title = normalizeTitle(parsedInput.title)
    const description = normalizeDescription(parsedInput.description)
    const excerpt = computeExcerpt(parsedInput.content)

    const stored = await pasteContentStore.normal(content[0])
    const create = (tx: Prisma.TransactionClient) =>
      tx.paste.create({
        data: {
          title,
          description,
          excerpt,
          syntax: parsedInput.syntax,
          type: PasteType.Normal,
          languageStats: languageStats(content, parsedInput.syntax),
          currentVersion: 1,
          ...stored,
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

    const newPaste = await withPublisher(
      writer,
      { kind: 'snippet' },
      parsedInput.captcha,
      create
    )

    revalidatePath('/dashboard')
    revalidatePath('/dashboard/snippets')
    if (parsedInput.redirect) {
      redirect(`/v/${newPaste.id}`)
    }
    return { id: newPaste.id }
  })

export const createGistAction = authActionClient
  .metadata({ actionName: 'createGist' })
  .inputSchema(CreateGistFormSchema)
  .outputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput, ctx }) => {
    const title = normalizeTitle(parsedInput.title)
    const description = normalizeDescription(parsedInput.description)
    const content = gistFiles(parsedInput)
    const snapshot = await pasteContentStore.prepare(content)
    const excerpt = computeExcerpt(content[0].content)
    const poster =
      parsedInput.poster?.trim() || ctx.user.name?.trim() || 'Anonymous'
    const commitMessage = parsedInput.commitMessage?.trim() || 'Initial commit'

    const expiredAt =
      parsedInput.expiration === -1
        ? null
        : new Date(Date.now() + parsedInput.expiration * 1000)

    const newPaste = await withPublisher(
      ctx,
      { kind: 'gist' },
      parsedInput.captcha,
      async (tx) => {
        const created = await tx.paste.create({
          data: {
            title,
            description,
            excerpt,
            syntax: content[0].syntax,
            type: PasteType.Gist,
            languageStats: languageStats(content, content[0].syntax),
            currentVersion: 1,
            ...snapshot.head,
            poster,
            userId: ctx.user.id,
            expiredAt
          },
          select: { id: true }
        })

        const shortHash = generateShortHash({
          pasteId: created.id,
          version: 1,
          title,
          syntax: content[0].syntax,
          content: JSON.stringify(content)
        })

        await snapshot.append(tx, {
          pasteId: created.id,
          version: 1,
          shortHash,
          message: commitMessage,
          title,
          description,
          syntax: content[0].syntax,
          authorId: ctx.user.id
        })

        return created
      }
    )

    revalidatePath('/dashboard')
    revalidatePath('/dashboard/snippets')
    if (parsedInput.redirect) {
      redirect(`/v/${newPaste.id}`)
    }
    return { id: newPaste.id }
  })

export const commitPasteRevisionAction = authActionClient
  .metadata({ actionName: 'commitPasteRevision' })
  .inputSchema(CommitPasteRevisionSchema)
  .outputSchema(
    z.object({
      id: z.string(),
      version: z.number().int(),
      shortHash: z.string()
    })
  )
  .action(async ({ parsedInput, ctx }) => {
    const existing = await client.paste.findFirst({
      where: {
        id: parsedInput.pasteId,
        ...visiblePasteWhere()
      },
      select: {
        ...headFields,
        userId: true,
        title: true,
        description: true
      }
    })

    if (!existing || existing.userId !== ctx.user.id) {
      throw new ActionError('NOT_FOUND', 'errors.not_found', {
        fallbackMessage: 'Requested resource was not found.'
      })
    }

    const title = normalizeTitle(parsedInput.title)
    const description = normalizeDescription(parsedInput.description)
    const previous = await pasteContentStore.head(client, existing)
    if (!previous.length) throw new ActionError('NOT_FOUND', 'errors.not_found')
    const content = gistFiles(parsedInput, previous)
    const snapshot = await pasteContentStore.prepare(
      content,
      existing.type === PasteType.Gist && existing.content === null
        ? previous
        : undefined
    )
    const excerpt = computeExcerpt(content[0].content)
    const result = await withPublisher(
      ctx,
      { kind: 'commit', pasteId: existing.id },
      parsedInput.captcha,
      async (tx) => {
        const existingRevisions = await tx.pasteRevision.findMany({
          where: { pasteId: existing.id },
          orderBy: { version: 'desc' },
          take: 1,
          select: { version: true }
        })

        let baseVersion = existing.currentVersion ?? 1

        // Ensure baseline v1 snapshot exists before committing v2 when editing a Normal paste
        if (existingRevisions.length === 0) {
          const baseline = await pasteContentStore.prepare(previous)
          const prevFirstContent = previous[0]
          const prevText = prevFirstContent?.content ?? ''
          const baseHash = generateShortHash({
            pasteId: existing.id,
            version: 1,
            title: existing.title ?? '',
            syntax: existing.syntax,
            content: prevText
          })
          await baseline.append(tx, {
            pasteId: existing.id,
            version: 1,
            shortHash: baseHash,
            message: 'Initial commit',
            title: existing.title ?? '',
            description: existing.description,
            syntax: existing.syntax,
            authorId: ctx.user.id
          })
          baseVersion = 1
        } else {
          baseVersion = Math.max(baseVersion, existingRevisions[0].version)
        }

        const nextVersion = baseVersion + 1
        const shortHash = generateShortHash({
          pasteId: existing.id,
          version: nextVersion,
          title,
          syntax: content[0].syntax,
          content: JSON.stringify(content)
        })
        const commitMessage =
          parsedInput.commitMessage?.trim() || `Update to v${nextVersion}`

        await tx.paste.update({
          where: {
            ...visiblePasteWhere(),
            id: existing.id,
            userId: ctx.user.id,
            currentVersion: existing.currentVersion
          },
          data: {
            title,
            description,
            excerpt,
            syntax: content[0].syntax,
            type: PasteType.Gist,
            languageStats: languageStats(content, content[0].syntax),
            currentVersion: nextVersion,
            ...snapshot.head
          }
        })

        await snapshot.append(tx, {
          pasteId: existing.id,
          version: nextVersion,
          shortHash,
          message: commitMessage,
          title,
          description,
          syntax: content[0].syntax,
          authorId: ctx.user.id
        })

        return { id: existing.id, version: nextVersion, shortHash }
      }
    )

    invalidatePasteCache(existing.id)
    revalidatePath('/dashboard')
    revalidatePath('/dashboard/snippets')
    revalidatePath(`/v/${existing.id}`)
    return result
  })

export const revertPasteRevisionAction = authActionClient
  .metadata({ actionName: 'revertPasteRevision' })
  .inputSchema(RevertPasteRevisionSchema)
  .outputSchema(
    z.object({
      id: z.string(),
      version: z.number().int(),
      shortHash: z.string()
    })
  )
  .action(async ({ parsedInput, ctx }) => {
    const existing = await client.paste.findFirst({
      where: {
        id: parsedInput.pasteId,
        ...visiblePasteWhere()
      },
      select: {
        id: true,
        userId: true,
        currentVersion: true
      }
    })

    if (!existing || existing.userId !== ctx.user.id) {
      throw new ActionError('NOT_FOUND', 'errors.not_found', {
        fallbackMessage: 'Requested resource was not found.'
      })
    }

    const target = await client.pasteRevision.findFirst({
      where: {
        pasteId: existing.id,
        version: parsedInput.targetVersion,
        paste: visiblePasteWhere()
      }
    })

    if (!target) {
      throw new ActionError('NOT_FOUND', 'errors.not_found', {
        fallbackMessage: 'Requested revision was not found.'
      })
    }

    const [nextContent] = await pasteContentStore.revisions(
      client,
      existing.id,
      [target]
    )
    const snapshot = await pasteContentStore.prepare(
      nextContent,
      target.content === null ? nextContent : undefined
    )
    const targetFirst = nextContent[0]
    const targetText = targetFirst?.content ?? ''
    const excerpt = computeExcerpt(targetText)
    const result = await withPublisher(
      ctx,
      {
        kind: 'revert',
        pasteId: existing.id,
        targetVersion: parsedInput.targetVersion
      },
      parsedInput.captcha,
      async (tx) => {
        const latest = await tx.pasteRevision.findFirst({
          where: { pasteId: existing.id },
          orderBy: { version: 'desc' },
          select: { version: true }
        })
        const nextVersion =
          Math.max(existing.currentVersion ?? 1, latest?.version ?? 1) + 1
        const shortHash = generateShortHash({
          pasteId: existing.id,
          version: nextVersion,
          title: target.title,
          syntax: target.syntax,
          content: JSON.stringify(nextContent)
        })
        const message = `Revert to v${target.version} (${target.shortHash})`

        await tx.paste.update({
          where: {
            ...visiblePasteWhere(),
            id: existing.id,
            userId: ctx.user.id,
            currentVersion: existing.currentVersion
          },
          data: {
            title: target.title,
            description: target.description,
            excerpt,
            syntax: target.syntax,
            type: PasteType.Gist,
            languageStats: languageStats(nextContent, target.syntax),
            currentVersion: nextVersion,
            ...snapshot.head
          }
        })

        await snapshot.append(tx, {
          pasteId: existing.id,
          version: nextVersion,
          shortHash,
          message,
          title: target.title,
          description: target.description,
          syntax: target.syntax,
          authorId: ctx.user.id
        })

        return { id: existing.id, version: nextVersion, shortHash }
      }
    )

    invalidatePasteCache(existing.id)
    revalidatePath('/dashboard')
    revalidatePath('/dashboard/snippets')
    revalidatePath(`/v/${existing.id}`)
    return result
  })

export const upgradePasteToGistAction = authActionClient
  .metadata({ actionName: 'upgradePasteToGist' })
  .inputSchema(UpgradePasteToGistSchema)
  .outputSchema(
    z.object({
      id: z.string(),
      type: z.number().int(),
      currentVersion: z.number().int()
    })
  )
  .action(async ({ parsedInput, ctx }) => {
    const existing = await client.paste.findFirst({
      where: {
        id: parsedInput.pasteId,
        ...visiblePasteWhere()
      },
      select: {
        ...headFields,
        userId: true,
        title: true,
        description: true
      }
    })

    if (!existing || existing.userId !== ctx.user.id) {
      throw new ActionError('NOT_FOUND', 'errors.not_found', {
        fallbackMessage: 'Requested resource was not found.'
      })
    }

    const title =
      parsedInput.title !== undefined
        ? normalizeTitle(parsedInput.title)
        : (existing.title ?? '')
    const description =
      parsedInput.description !== undefined
        ? normalizeDescription(parsedInput.description)
        : existing.description
    const previous = await pasteContentStore.head(client, existing)
    const firstContent = previous[0]
    const rawText = firstContent?.content ?? ''
    const excerpt = computeExcerpt(rawText)
    const updatedContent: Content[] = previous.map((file, i) => ({
      ...file,
      type: PasteType.Gist,
      id: file.id ?? crypto.randomBytes(12).toString('hex'),
      filename: file.filename || defaultFilename(file.syntax, i + 1)
    }))
    const snapshot = await pasteContentStore.prepare(updatedContent)
    const result = await withPublisher(
      ctx,
      { kind: 'upgrade', pasteId: existing.id },
      parsedInput.captcha,
      async (tx) => {
        const existingRev = await tx.pasteRevision.findFirst({
          where: { pasteId: existing.id },
          orderBy: { version: 'desc' },
          select: { version: true }
        })

        const version = Math.max(
          existing.currentVersion ?? 1,
          existingRev?.version ?? 1
        )

        await tx.paste.update({
          where: {
            ...visiblePasteWhere(),
            id: existing.id,
            userId: ctx.user.id,
            currentVersion: existing.currentVersion
          },
          data: {
            type: PasteType.Gist,
            title,
            description,
            excerpt,
            languageStats: languageStats(updatedContent, existing.syntax),
            currentVersion: version,
            ...(!existingRev && snapshot.head)
          }
        })

        if (!existingRev) {
          const shortHash = generateShortHash({
            pasteId: existing.id,
            version: 1,
            title,
            syntax: existing.syntax,
            content: rawText
          })
          await snapshot.append(tx, {
            pasteId: existing.id,
            version,
            shortHash,
            message: 'Initial commit',
            title,
            description,
            syntax: existing.syntax,
            authorId: ctx.user.id
          })
        }

        return {
          id: existing.id,
          type: PasteType.Gist,
          currentVersion: version
        }
      }
    )

    invalidatePasteCache(existing.id)
    revalidatePath('/dashboard')
    revalidatePath('/dashboard/snippets')
    revalidatePath(`/v/${existing.id}`)
    return result
  })

export const deletePasteAction = authActionClient
  .metadata({ actionName: 'deletePaste' })
  .inputSchema(
    z.strictObject({
      id: z.string().min(1),
      removedAt: z.iso.datetime().optional()
    })
  )
  .outputSchema(z.object({ id: z.string() }))
  .action(async ({ parsedInput, ctx }) => {
    // Separate intents so a concurrent restore cannot turn a waiver into a
    // deletion of a newly visible paste (or vice versa).
    const removedAt = parsedInput.removedAt
      ? new Date(parsedInput.removedAt)
      : null
    const res = await withActiveWriter(ctx.session, (tx) =>
      tx.paste.updateMany({
        where: {
          id: parsedInput.id,
          userId: ctx.user.id,
          deletedAt: removedAt,
          adminRemovedAt: removedAt
        },
        data: {
          deletedAt: removedAt ?? new Date(),
          adminRemovedAt: null
        }
      })
    )
    if (res.count === 0) {
      throw new ActionError('NOT_FOUND', 'errors.not_found', {
        fallbackMessage: 'Requested resource was not found.'
      })
    }
    invalidatePasteCache(parsedInput.id)
    invalidatePasteCommentsCache(parsedInput.id)
    revalidatePath('/dashboard')
    revalidatePath('/dashboard/snippets')
    revalidatePath('/admin/pastes')
    revalidatePath('/dashboard/notifications')
    revalidatePath('/v/' + parsedInput.id)
    return { id: parsedInput.id }
  })

export const searchExtraFilenamesAction = authActionClient
  .metadata({ actionName: 'searchExtraFilenames' })
  .inputSchema(
    z.object({ query: z.string().trim().min(1).max(MAX_FILENAME_LENGTH) })
  )
  .outputSchema(z.array(z.string()))
  .action(async ({ parsedInput, ctx }) =>
    searchExtraFilenames(ctx.user.id, parsedInput.query)
  )

/**
 * On-demand server-side Shiki dual-theme tokenization for a revision's changed files.
 * Enforces `visiblePasteWhere()` so deleted or expired pastes can never be queried.
 */
export const getRevisionDiffTokensAction = publicActionClient
  .metadata({ actionName: 'getRevisionDiffTokens' })
  .inputSchema(GetRevisionDiffTokensSchema)
  .outputSchema(RevisionDiffTokensResponseSchema)
  .action(async ({ parsedInput }) => {
    const paste = await client.paste.findFirst({
      where: {
        id: parsedInput.pasteId,
        ...visiblePasteWhere()
      },
      select: { id: true }
    })

    if (!paste) {
      throw new ActionError('NOT_FOUND', 'errors.not_found', {
        fallbackMessage: 'Requested resource was not found.'
      })
    }

    const revisions = await client.pasteRevision.findMany({
      where: {
        pasteId: paste.id,
        paste: visiblePasteWhere(),
        version: { lte: parsedInput.version }
      },
      orderBy: { version: 'desc' },
      take: 2,
      select: {
        version: true,
        fileCount: true,
        content: true
      }
    })

    const current = revisions[0]
    if (!current || current.version !== parsedInput.version) {
      throw new ActionError('NOT_FOUND', 'errors.not_found', {
        fallbackMessage: 'Requested revision was not found.'
      })
    }

    const [afterFiles, beforeFiles = []] = await pasteContentStore.revisions(
      client,
      paste.id,
      revisions
    )
    const pairs = matchMultiFilePairs(beforeFiles, afterFiles)

    const entries = await Promise.all(
      pairs
        .filter(
          (pair) =>
            pair.status !== 'unchanged' &&
            pair.oldFile?.content !== pair.newFile?.content
        )
        .map(async (pair) => {
          const [oldLines, newLines] = await Promise.all([
            pair.oldFile
              ? tokenizeCodeLines(
                  pair.oldFile.content,
                  pair.oldFile.syntax
                ).catch(() => null)
              : Promise.resolve(null),
            pair.newFile
              ? tokenizeCodeLines(
                  pair.newFile.content,
                  pair.newFile.syntax
                ).catch(() => null)
              : Promise.resolve(null)
          ])
          const fallback =
            (Boolean(pair.oldFile?.content) && oldLines === null) ||
            (Boolean(pair.newFile?.content) && newLines === null)
          return [
            pair.key,
            {
              oldLines,
              newLines,
              ...(fallback ? { fallback: true } : {})
            }
          ] as const
        })
    )

    const files: RevisionDiffTokensMap = Object.fromEntries(entries)
    // Recheck after costly highlighting, including expiry while it ran.
    if (
      parsedInput.includeSnapshots &&
      !(await client.paste.findFirst({
        where: { id: paste.id, ...visiblePasteWhere() },
        select: { id: true }
      }))
    )
      throw new ActionError('NOT_FOUND', 'errors.not_found')
    return {
      ...(parsedInput.includeSnapshots && {
        snapshots: { before: beforeFiles, after: afterFiles }
      }),
      version: current.version,
      files
    }
  })
