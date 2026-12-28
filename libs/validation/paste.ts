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

export const CreateGistFormSchema = z.object({
  poster: z
    .string()
    .trim()
    .max(20, {
      error: 'components.code_form.validation.poster.too_long'
    })
    .optional(),
  title: TitleFieldSchema.optional(),
  description: DescriptionFieldSchema.optional(),
  syntax: SyntaxFieldSchema,
  expiration: ExpirationPreprocessSchema.default(-1),
  content: ContentFieldSchema,
  commitMessage: CommitMessageFieldSchema.optional(),
  redirect: RedirectPreprocessSchema
})

export const CommitPasteRevisionSchema = z.object({
  pasteId: z.string().min(1),
  title: TitleFieldSchema.optional(),
  description: DescriptionFieldSchema.optional(),
  syntax: SyntaxFieldSchema,
  content: ContentFieldSchema,
  commitMessage: CommitMessageFieldSchema.optional()
})

export const RevertPasteRevisionSchema = z.object({
  pasteId: z.string().min(1),
  targetVersion: z.number().int().min(1)
})

export const UpgradePasteToGistSchema = z.object({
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
  type: z.enum(PasteType).default(PasteType.Normal),
  syntax: SyntaxFieldSchema,
  filename: z.string().min(1, {
    error: 'components.code_form.validation.filename.required'
  }),
  content: ContentFieldSchema
})

export type Content = z.infer<typeof ContentSchema>
