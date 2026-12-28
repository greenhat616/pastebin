'use client'

import {
  renderPastePreviewAction,
  submitPasteNormalAction
} from '@/actions/paste'
import { getShikiAllSupportedLanguages } from '@/libs/shiki/languages'
import { getFieldError } from '@/libs/validation/messages'
import { CreateNormalSnippetClientFormSchema } from '@/libs/validation/paste'
import { classNames } from '@/utils/helper'
import { Box, Card, Flex, Input, Textarea } from '@chakra-ui/react'
import { useForm, useStore } from '@tanstack/react-form'
import { Select } from 'chakra-react-select'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from './ui/button'
import { Field } from './ui/field'
import { toaster } from './ui/toaster'

type Props = {
  defaultNickname?: string
  className?: string
  variant?: 'card' | 'plain'
  onSuccess?: (pasteID: string) => void // If it exists, it prevents auto redirect and calls onSuccess instead.
}

type SelectOption<T> = {
  label: string
  value: T
}

const MAX_CONTENT_LENGTH = 65535
const syntaxes = getShikiAllSupportedLanguages()

export function CreateNormalSnippet(props: Props) {
  const { variant = 'card' } = props
  const t = useTranslations()

  const syntaxOptions = useMemo<SelectOption<string>[]>(
    () => [
      {
        label: t('components.code_form.form.syntax.plain_text'),
        value: 'text'
      },
      ...syntaxes.map((syntax) => ({
        label: syntax.name || syntax.id,
        value: syntax.id
      }))
    ],
    [t]
  )

  const expirationOptions = useMemo<SelectOption<number>[]>(
    () => [
      {
        label: t('components.code_form.form.expiration.options.none'),
        value: -1
      },
      {
        label: t('components.code_form.form.expiration.options.thirty_minutes'),
        value: 60 * 30
      },
      {
        label: t('components.code_form.form.expiration.options.one_hour'),
        value: 60 * 60
      },
      {
        label: t('components.code_form.form.expiration.options.one_day'),
        value: 60 * 60 * 24
      },
      {
        label: t('components.code_form.form.expiration.options.one_week'),
        value: 60 * 60 * 24 * 7
      },
      {
        label: t('components.code_form.form.expiration.options.one_month'),
        value: 60 * 60 * 24 * 30
      },
      {
        label: t('components.code_form.form.expiration.options.one_year'),
        value: 60 * 60 * 24 * 365
      }
    ],
    [t]
  )

  const [isPreview, setPreview] = useState(false)
  const [previewState, setPreviewState] = useState<{
    key: string
    html: string
  }>({ key: '', html: '' })

  const { executeAsync, isPending, result } = useAction(
    submitPasteNormalAction,
    {
      onSuccess({ data }) {
        if (props.onSuccess && data?.id) {
          props.onSuccess(data.id)
        }
      },
      onError({ error }) {
        const message =
          error.serverError?.message ??
          (error.validationErrors
            ? t('components.code_form.feedback.validation_failed')
            : 'Unknown error')
        toaster.create({
          title: t('components.code_form.feedback.fail.title'),
          description: t('components.code_form.feedback.fail.description', {
            error: message
          }),
          type: 'error'
        })
      }
    }
  )

  const form = useForm({
    defaultValues: {
      poster: props.defaultNickname || '',
      syntax: 'text',
      expiration: 60 * 30,
      content: '',
      redirect: !props.onSuccess
    },
    validators: {
      onSubmit: CreateNormalSnippetClientFormSchema
    },
    onSubmit: async ({ value }) => {
      await executeAsync({
        poster: value.poster,
        syntax: value.syntax,
        expiration: value.expiration,
        content: value.content,
        redirect: !props.onSuccess
      })
    }
  })

  const serverFieldErrors = result.validationErrors?.fieldErrors
  const contentRef = useRef<HTMLTextAreaElement>(null)
  const previewSeqRef = useRef(0)

  const currentContent = useStore(form.store, (state) => state.values.content)
  const deferredContent = useDeferredValue(currentContent)
  const currentSyntax = useStore(
    form.store,
    (state) => state.values.syntax || 'text'
  )
  const previewKey = `${currentSyntax}:${deferredContent}`
  const contentPreview =
    previewState.key === previewKey ? previewState.html : 'Rendering...'

  useEffect(() => {
    if (!isPreview) return
    const seq = ++previewSeqRef.current
    const currentKey = `${currentSyntax}:${deferredContent}`
    void renderPastePreviewAction({
      content: deferredContent,
      syntax: currentSyntax
    })
      .then((res) => {
        if (seq !== previewSeqRef.current) return
        if (!res?.data) {
          setPreviewState({
            key: currentKey,
            html: `Rendering Error: ${res?.serverError?.message || 'Unknown error'}.`
          })
          return
        }
        setPreviewState({ key: currentKey, html: res.data.html })
      })
      .catch((err) => {
        if (seq !== previewSeqRef.current) return
        console.error(err)
        setPreviewState({
          key: currentKey,
          html: `Rendering Error: ${
            (err as Error)?.message
          }. You can see the error in the console.`
        })
      })
  }, [isPreview, deferredContent, currentSyntax])

  const isCard = variant === 'card'

  return (
    <form
      className={classNames(
        isCard &&
          'overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-sm',
        props.className
      )}
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <div
        className={classNames(
          'grid grid-cols-1 gap-4 md:grid-cols-3',
          isCard && 'border-b border-border bg-muted/30 p-5 sm:p-6'
        )}
      >
        <form.Field name="poster">
          {(field) => {
            const errorText = getFieldError(
              field.state.meta.errors,
              serverFieldErrors?.poster,
              t
            )
            return (
              <Field
                w="100%"
                invalid={!!errorText}
                label={t('components.code_form.form.poster.label')}
                errorText={errorText}
                helperText={t('components.code_form.form.poster.helper_text')}
              >
                <Input
                  name={field.name}
                  type="text"
                  bg="hsl(var(--surface-field))"
                  borderColor="hsl(var(--border))"
                  rounded="lg"
                  placeholder={t(
                    'components.code_form.form.poster.placeholder'
                  )}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </Field>
            )
          }}
        </form.Field>

        <form.Field name="syntax">
          {(field) => {
            const errorText = getFieldError(
              field.state.meta.errors,
              serverFieldErrors?.syntax,
              t
            )
            return (
              <Field
                w="100%"
                invalid={!!errorText}
                label={t('components.code_form.form.syntax.label')}
                errorText={errorText}
              >
                <Select<SelectOption<string>, false>
                  instanceId="syntax"
                  name={field.name}
                  className="w-full cursor-text"
                  chakraStyles={{
                    container: (provided) => ({
                      ...provided,
                      width: '100%'
                    }),
                    control: (provided) => ({
                      ...provided,
                      borderRadius: 'var(--chakra-radii-lg)',
                      borderColor: 'hsl(var(--border))',
                      backgroundColor: 'hsl(var(--surface-field))'
                    })
                  }}
                  options={syntaxOptions}
                  placeholder={t(
                    'components.code_form.form.syntax.placeholder'
                  )}
                  value={
                    syntaxOptions.find((o) => o.value === field.state.value) ??
                    null
                  }
                  onChange={(option) => {
                    field.handleChange(option ? option.value : '')
                  }}
                />
              </Field>
            )
          }}
        </form.Field>

        <form.Field name="expiration">
          {(field) => {
            const errorText = getFieldError(
              field.state.meta.errors,
              serverFieldErrors?.expiration,
              t
            )
            return (
              <Field
                w="100%"
                invalid={!!errorText}
                label={t('components.code_form.form.expiration.label')}
                errorText={errorText}
                helperText={t(
                  'components.code_form.form.expiration.helper_text'
                )}
              >
                <Select<SelectOption<number>, false>
                  instanceId="expiration"
                  name={field.name}
                  className="w-full cursor-text"
                  chakraStyles={{
                    container: (provided) => ({
                      ...provided,
                      width: '100%'
                    }),
                    control: (provided) => ({
                      ...provided,
                      borderRadius: 'var(--chakra-radii-lg)',
                      borderColor: 'hsl(var(--border))',
                      backgroundColor: 'hsl(var(--surface-field))'
                    })
                  }}
                  options={expirationOptions}
                  placeholder={t(
                    'components.code_form.form.expiration.placeholder'
                  )}
                  value={
                    expirationOptions.find(
                      (o) => o.value === field.state.value
                    ) ?? null
                  }
                  onChange={(option) => {
                    field.handleChange(option ? option.value : -1)
                  }}
                />
              </Field>
            )
          }}
        </form.Field>
      </div>

      <Box className={classNames(isCard ? 'p-5 sm:p-6' : 'mt-4')}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-foreground">
            {t('components.code_form.form.content.label')}
          </span>
          <div className="flex items-center gap-3">
            <span className="text-xs tabular-nums text-muted-foreground">
              {t('components.code_form.form.content.characters', {
                count: currentContent.length,
                max: MAX_CONTENT_LENGTH
              })}
            </span>
            <div
              role="group"
              aria-label="Editor mode"
              className="inline-flex rounded-lg border border-border bg-muted/60 p-0.5 text-xs"
            >
              <button
                type="button"
                aria-pressed={!isPreview}
                onClick={() => {
                  setPreview(false)
                  contentRef.current?.focus()
                }}
                className={classNames(
                  'rounded-md px-2.5 py-1 font-medium transition-colors',
                  !isPreview
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('components.code_form.form.actions.edit')}
              </button>
              <button
                type="button"
                aria-pressed={isPreview}
                onClick={() => setPreview(true)}
                className={classNames(
                  'rounded-md px-2.5 py-1 font-medium transition-colors',
                  isPreview
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('components.code_form.form.actions.preview')}
              </button>
            </div>
          </div>
        </div>

        <form.Field name="content">
          {(field) => {
            const errorText = getFieldError(
              field.state.meta.errors,
              serverFieldErrors?.content,
              t
            )
            return (
              <Field invalid={!!errorText} errorText={errorText}>
                <Card.Root
                  variant="outline"
                  height="380px"
                  rounded="xl"
                  p={0}
                  hidden={!isPreview}
                  overflow="hidden"
                  data-testid="snippet-preview-card"
                >
                  <Card.Body
                    paddingX="1.25rem"
                    paddingY="1rem"
                    lineHeight="tall"
                    dangerouslySetInnerHTML={{ __html: contentPreview }}
                    className="font-code h-full overflow-y-auto text-sm"
                    onClick={() => {
                      setPreview((s) => !s)
                      contentRef.current?.focus()
                    }}
                  />
                </Card.Root>

                <Textarea
                  ref={contentRef}
                  className={classNames(
                    'font-code text-sm leading-relaxed',
                    isPreview && 'hidden'
                  )}
                  name={field.name}
                  aria-label={t('components.code_form.form.content.label')}
                  placeholder={t(
                    'components.code_form.form.content.placeholder'
                  )}
                  bg="hsl(var(--surface-field))"
                  borderColor="hsl(var(--border))"
                  rounded="xl"
                  padding="1rem"
                  height="380px"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  resize="vertical"
                />
              </Field>
            )
          }}
        </form.Field>
      </Box>

      <Flex
        className={classNames(
          isCard
            ? 'flex-col gap-3 border-t border-border bg-muted/20 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6'
            : 'mt-4 justify-end gap-3 md:mt-6'
        )}
      >
        {isCard && (
          <p className="text-xs text-muted-foreground">
            {t('components.code_form.form.hint')}
          </p>
        )}
        <Flex justify="flex-end" gap={3}>
          <Button
            type="button"
            variant="outline"
            rounded="lg"
            onClick={() => setPreview((s) => !s)}
          >
            {isPreview
              ? t('components.code_form.form.actions.edit')
              : t('components.code_form.form.actions.preview')}
          </Button>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => {
              const loading = isSubmitting || isPending
              return (
                <Button
                  colorPalette="blue"
                  variant="solid"
                  rounded="lg"
                  px={6}
                  type="submit"
                  loading={loading}
                  disabled={loading}
                  loadingText={t('components.code_form.form.submitting')}
                >
                  {t('components.code_form.form.actions.submit')}
                </Button>
              )
            }}
          </form.Subscribe>
        </Flex>
      </Flex>
    </form>
  )
}
