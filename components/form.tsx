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
  onSuccess?: (pasteID: string) => void // If it exists, it prevents auto redirect and calls onSuccess instead.
}

type SelectOption<T> = {
  label: string
  value: T
}

const syntaxes = getShikiAllSupportedLanguages()

export function CreateNormalSnippet(props: Props) {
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

  return (
    <form
      className={props.className}
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <Flex gap={4} direction={{ base: 'column', md: 'row' }}>
        <form.Field name="poster">
          {(field) => {
            const errorText = getFieldError(
              field.state.meta.errors,
              serverFieldErrors?.poster,
              t
            )
            return (
              <Field
                w={{ base: '100%', md: '33.3333%' }}
                invalid={!!errorText}
                label={t('components.code_form.form.poster.label')}
                errorText={errorText}
                helperText={t('components.code_form.form.poster.helper_text')}
              >
                <Input
                  name={field.name}
                  type="text"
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
                w={{ base: '100%', md: '33.3333%' }}
                invalid={!!errorText}
                label={t('components.code_form.form.syntax.label')}
                errorText={errorText}
              >
                <Select<SelectOption<string>, false>
                  instanceId="syntax"
                  name={field.name}
                  className="cursor-text"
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
                w={{ base: '100%', md: '33.3333%' }}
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
                  className="cursor-text"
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
      </Flex>

      <Box className="mt-4">
        <form.Field name="content">
          {(field) => {
            const errorText = getFieldError(
              field.state.meta.errors,
              serverFieldErrors?.content,
              t
            )
            return (
              <Field
                invalid={!!errorText}
                label={t('components.code_form.form.content.label')}
                errorText={errorText}
              >
                <Card.Root
                  variant="outline"
                  height="md"
                  p={0}
                  hidden={!isPreview}
                >
                  <Card.Body
                    paddingX="1em"
                    paddingY="0.5em"
                    lineHeight="short"
                    dangerouslySetInnerHTML={{ __html: contentPreview }}
                    className="overflow-y-auto"
                    onClick={() => {
                      setPreview((s) => !s)
                      contentRef.current?.focus()
                    }}
                  />
                </Card.Root>

                <Textarea
                  ref={contentRef}
                  className={classNames('font-mono', isPreview && 'hidden')}
                  name={field.name}
                  placeholder={t(
                    'components.code_form.form.content.placeholder'
                  )}
                  height="md"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  resize="none"
                />
              </Field>
            )
          }}
        </form.Field>
      </Box>

      <Flex className="mt-4 md:mt-6" justify="flex-end" gap={4}>
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => {
            const loading = isSubmitting || isPending
            return (
              <Button
                colorScheme="blue"
                variant="solid"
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
        <Button
          type="button"
          variant="outline"
          onClick={() => setPreview((s) => !s)}
        >
          {t('components.code_form.form.actions.preview')}
        </Button>
      </Flex>
    </form>
  )
}
