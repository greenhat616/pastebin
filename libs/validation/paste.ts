import { proofSchema } from '@/libs/captcha/proof'
import { PasteType } from '@/enums/paste'
import { isSupportedShikiLanguage } from '@/libs/shiki/languages'
import { z } from 'zod'

export const CreateSnippetSupportedExpiration = [
  -1, // never
  60 * 30, // 30 minutes
  60 * 60, // 1 hour
  60 * 60 * 24, // 1 day
  60 * 60 * 24 * 7, // 1 week
  60 * 60 * 24 * 30, // 1 month
  60 * 60 * 24 * 365 // 1 year
]

export const MAX_TITLE_LENGTH = 120
export const MAX_DESCRIPTION_LENGTH = 500
export const MAX_COMMIT_MESSAGE_LENGTH = 200
export const MAX_CONTENT_LENGTH = 65535

const SyntaxFieldSchema = z
  .string()
  .min(1, {
    error: 'components.code_form.validation.syntax.required'
  })
  .refine((syntax) => isSupportedShikiLanguage(syntax) || syntax === 'text', {
    error: 'components.code_form.validation.syntax.invalid'
  })

const ContentFieldSchema = z
  .string()
  .min(1, {
    error: 'components.code_form.validation.content.required'
  })
  .max(MAX_CONTENT_LENGTH, {
    error: 'components.code_form.validation.content.too_long'
  })

const TitleFieldSchema = z.string().trim().max(MAX_TITLE_LENGTH, {
  error: 'components.code_form.validation.title.too_long'
})

const DescriptionFieldSchema = z.string().trim().max(MAX_DESCRIPTION_LENGTH, {
  error: 'components.code_form.validation.description.too_long'
})

const CommitMessageFieldSchema = z
  .string()
  .trim()
  .max(MAX_COMMIT_MESSAGE_LENGTH, {
    error: 'components.code_form.validation.commit_message.too_long'
  })

const ExpirationPreprocessSchema = z.preprocess(
  (x) => (typeof x === 'number' ? x : Number(x)),
  z
    .number()
    .int()
    .refine(
      (expiration) => CreateSnippetSupportedExpiration.includes(expiration),
      {
        error: 'components.code_form.validation.expiration.invalid'
      }
    )
)

const RedirectPreprocessSchema = z
  .preprocess((val) => {
    if (val === undefined || val === null || val === '') return undefined
    if (typeof val === 'boolean') return val
    if (val === 1 || val === '1' || val === 'true') return true
    if (val === 0 || val === '0' || val === 'false') return false
    return val
  }, z.boolean().default(true))
  .optional()
  .transform((val) => val ?? true)

export const CreateNormalSnippetClientFormSchema = z.object({
  poster: z
    .string()
    .trim()
    .min(1, {
      error: 'components.code_form.validation.poster.required'
    })
    .max(20, {
      error: 'components.code_form.validation.poster.too_long'
    }),
  title: TitleFieldSchema.optional().default(''),
  description: DescriptionFieldSchema.optional().default(''),
  syntax: SyntaxFieldSchema,
  expiration: z
    .number()
    .int()
    .refine(
      (expiration) => CreateSnippetSupportedExpiration.includes(expiration),
      {
        error: 'components.code_form.validation.expiration.invalid'
      }
    ),
  content: ContentFieldSchema,
  commitMessage: CommitMessageFieldSchema.optional().default(''),
  redirect: z.boolean()
})

export const CreateNormalSnippetFormSchema = z.object({
  captcha: proofSchema.optional(),
  poster: z
    .string()
    .trim()
    .min(1, {
      error: 'components.code_form.validation.poster.required'
    })
    .max(20, {
      error: 'components.code_form.validation.poster.too_long'
    }),
  title: TitleFieldSchema.optional(),
  description: DescriptionFieldSchema.optional(),
  syntax: SyntaxFieldSchema,
  expiration: ExpirationPreprocessSchema,
  content: ContentFieldSchema,
  redirect: RedirectPreprocessSchema
})

export const MAX_GIST_FILES = 10
export const MAX_GIST_LENGTH = 262144
export const MAX_FILENAME_LENGTH = 120

export const FilenameSchema = z
  .string()
  .min(1, 'components.code_form.validation.filename.required')
  .max(MAX_FILENAME_LENGTH, 'components.code_form.validation.filename.invalid')
  .refine(
    (name) =>
      name.trim() === name &&
      !['.', '..'].includes(name) &&
      !/[\\/]/.test(name) &&
      !Array.from(name).some(
        (ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127
      ) &&
      name.isWellFormed(),
    'components.code_form.validation.filename.invalid'
  )

export const GistFileSchema = z.object({
  id: z
    .string()
    .regex(/^[\w-]{1,32}$/)
    .optional(),
  type: z.literal(PasteType.Gist).default(PasteType.Gist),
  filename: FilenameSchema,
  syntax: SyntaxFieldSchema,
  content: ContentFieldSchema
})

export const GistFilesSchema = z
  .array(GistFileSchema)
  .min(1)
  .max(MAX_GIST_FILES, 'components.code_form.validation.files.limit')
  .superRefine((files, ctx) => {
    const names = new Set<string>()
    const ids = new Set<string>()
    let total = 0
    files.forEach(({ id, filename, content }, i) => {
      const key = filename.toLowerCase()
      if (names.has(key))
        ctx.addIssue({
          code: 'custom',
          path: [i, 'filename'],
          message: 'components.code_form.validation.filename.duplicate'
        })
      names.add(key)
      if (id) {
        if (ids.has(id))
          ctx.addIssue({
            code: 'custom',
            path: [i, 'id'],
            message: 'components.code_form.validation.files.duplicate_id'
          })
        ids.add(id)
      }
      total += content.length
    })
    if (total > MAX_GIST_LENGTH)
      ctx.addIssue({
        code: 'custom',
        message: 'components.code_form.validation.files.total'
      })
  })

// Keep Phase 1 action inputs working, without allowing a malformed files array
// to fall through to the single-file branch.
const GistBodySchema = z.object({ files: GistFilesSchema }).or(
  z.object({
    files: z.undefined().optional(),
    syntax: SyntaxFieldSchema,
    content: ContentFieldSchema
  })
)
export type GistBody = z.output<typeof GistBodySchema>
export const CreateGistFormSchema = z
  .object({
    captcha: proofSchema.optional(),
    poster: z
      .string()
      .trim()
      .max(20, {
        error: 'components.code_form.validation.poster.too_long'
      })
      .optional(),
    title: TitleFieldSchema.optional(),
    description: DescriptionFieldSchema.optional(),
    expiration: ExpirationPreprocessSchema.default(-1),
    commitMessage: CommitMessageFieldSchema.optional(),
    redirect: RedirectPreprocessSchema
  })
  .and(GistBodySchema)

export const CommitPasteRevisionSchema = z
  .object({
    captcha: proofSchema.optional(),
    pasteId: z.string().min(1),
    title: TitleFieldSchema.optional(),
    description: DescriptionFieldSchema.optional(),
    commitMessage: CommitMessageFieldSchema.optional()
  })
  .and(GistBodySchema)

export const RevertPasteRevisionSchema = z.object({
  captcha: proofSchema.optional(),
  pasteId: z.string().min(1),
  targetVersion: z.number().int().min(1)
})

export const UpgradePasteToGistSchema = z.object({
  captcha: proofSchema.optional(),
  pasteId: z.string().min(1),
  title: TitleFieldSchema.optional(),
  description: DescriptionFieldSchema.optional()
})

export type CreateNormalSnippetFormInput = z.input<
  typeof CreateNormalSnippetFormSchema
>
export type CreateNormalSnippetForm = z.output<
  typeof CreateNormalSnippetFormSchema
>

export type CreateGistFormInput = z.input<typeof CreateGistFormSchema>
export type CreateGistForm = z.output<typeof CreateGistFormSchema>

export const RenderPastePreviewSchema = z.object({
  content: z.string().max(MAX_CONTENT_LENGTH),
  syntax: z
    .string()
    .default('text')
    .refine((syntax) => syntax === 'text' || isSupportedShikiLanguage(syntax))
})

export const ContentSchema = z.object({
  id: z.string().optional(),
  type: z.enum(PasteType).default(PasteType.Normal),
  syntax: SyntaxFieldSchema,
  filename: FilenameSchema.or(z.literal('')),
  content: ContentFieldSchema
})

export type Content = z.infer<typeof ContentSchema>

export type CommitPasteRevisionInput = z.input<typeof CommitPasteRevisionSchema>

export const GetRevisionDiffTokensSchema = z.object({
  includeSnapshots: z.boolean().optional(),
  pasteId: z.string().min(1),
  version: z.number().int().min(1)
})

const ShikiDiffTokenSchema = z.object({
  content: z.string(),
  lightColor: z.string().optional(),
  darkColor: z.string().optional(),
  fontStyle: z.number().int().optional()
})

const FileDiffSyntaxTokensSchema = z.object({
  oldLines: z.array(z.array(ShikiDiffTokenSchema)).nullable(),
  newLines: z.array(z.array(ShikiDiffTokenSchema)).nullable(),
  fallback: z.boolean().optional()
})

// Historical files can predate today's filename and language restrictions.
// Whitelist output fields without applying current authoring rules retroactively.
const SnapshotFileSchema = ContentSchema.extend({
  filename: z.string().default(''),
  syntax: z.string().default('text'),
  content: z.string()
})

export const RevisionDiffTokensResponseSchema = z.object({
  snapshots: z
    .object({
      before: z.array(SnapshotFileSchema),
      after: z.array(SnapshotFileSchema)
    })
    .optional(),
  version: z.number().int().min(1),
  files: z.record(z.string(), FileDiffSyntaxTokensSchema)
})
