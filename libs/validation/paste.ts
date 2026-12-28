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
  syntax: z
    .string()
    .min(1, {
      error: 'components.code_form.validation.syntax.required'
    })
    .refine((syntax) => isSupportedShikiLanguage(syntax) || syntax === 'text', {
      error: 'components.code_form.validation.syntax.invalid'
    }),
  expiration: z
    .number()
    .int()
    .refine(
      (expiration) => CreateSnippetSupportedExpiration.includes(expiration),
      {
        error: 'components.code_form.validation.expiration.invalid'
      }
    ),
  content: z
    .string()
    .min(1, {
      error: 'components.code_form.validation.content.required'
    })
    .max(65535, {
      error: 'components.code_form.validation.content.too_long'
    }),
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
  syntax: z
    .string()
    .min(1, {
      error: 'components.code_form.validation.syntax.required'
    })
    .refine((syntax) => isSupportedShikiLanguage(syntax) || syntax === 'text', {
      error: 'components.code_form.validation.syntax.invalid'
    }),
  expiration: z.preprocess(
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
  ),
  content: z
    .string()
    .min(1, {
      error: 'components.code_form.validation.content.required'
    })
    .max(65535, {
      error: 'components.code_form.validation.content.too_long'
    }),
  redirect: z
    .preprocess((val) => {
      if (val === undefined || val === null || val === '') return undefined
      if (typeof val === 'boolean') return val
      if (val === 1 || val === '1' || val === 'true') return true
      if (val === 0 || val === '0' || val === 'false') return false
      return val
    }, z.boolean().default(true))
    .optional()
    .transform((val) => val ?? true)
})

export type CreateNormalSnippetFormInput = z.input<
  typeof CreateNormalSnippetFormSchema
>
export type CreateNormalSnippetForm = z.output<
  typeof CreateNormalSnippetFormSchema
>

export const RenderPastePreviewSchema = z.object({
  content: z.string().max(65535),
  syntax: z
    .string()
    .default('text')
    .refine((syntax) => syntax === 'text' || isSupportedShikiLanguage(syntax))
})

export const ContentSchema = z.object({
  type: z.enum(PasteType).default(PasteType.Normal),
  syntax: z
    .string()
    .min(1, {
      error: 'components.code_form.validation.syntax.required'
    })
    .refine((syntax) => isSupportedShikiLanguage(syntax) || syntax === 'text', {
      error: 'components.code_form.validation.syntax.invalid'
    }),
  filename: z.string().min(1, {
    error: 'components.code_form.validation.filename.required'
  }),
  content: z
    .string()
    .min(1, {
      error: 'components.code_form.validation.content.required'
    })
    .max(65535, {
      error: 'components.code_form.validation.content.too_long'
    })
})

export type Content = z.infer<typeof ContentSchema>
