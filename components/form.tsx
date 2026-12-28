'use client'

import {
  renderPastePreviewAction,
  submitPasteNormalAction
} from '@/actions/paste'
import { MOTION_ENTER, MOTION_MICRO } from '@/libs/motion'
import { getShikiAllSupportedLanguages } from '@/libs/shiki/languages'
import { getFieldError } from '@/libs/validation/messages'
import { CreateNormalSnippetClientFormSchema } from '@/libs/validation/paste'
import { classNames } from '@/utils/helper'
import {
  Box,
  Card,
  chakra,
  Flex,
  Input,
  SegmentGroup,
  Separator,
  SimpleGrid,
  Text,
  Textarea
} from '@chakra-ui/react'
import { useForm, useStore } from '@tanstack/react-form'
import { Select, type ChakraStylesConfig } from 'chakra-react-select'
import { AnimatePresence, m } from 'motion/react'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import {
  HiOutlineCheck,
  HiOutlineClipboardDocument,
  HiOutlineEye,
  HiOutlinePencil
} from 'react-icons/hi2'
import styles from './form.module.css'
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

function buildSelectStyles<T>(): ChakraStylesConfig<SelectOption<T>, false> {
  return {
    container: (provided) => ({
      ...provided,
      width: '100%'
    }),
    control: (provided, state) => ({
      ...provided,
      minHeight: '40px',
      borderRadius: 'var(--chakra-radii-lg)',
      borderColor: state.isFocused
        ? 'var(--chakra-colors-teal-solid)'
        : 'var(--chakra-colors-border)',
      backgroundColor: 'var(--chakra-colors-bg-canvas)',
      boxShadow: state.isFocused
        ? '0 0 0 1px var(--chakra-colors-teal-solid)'
        : 'none',
      _hover: {
        borderColor: state.isFocused
          ? 'var(--chakra-colors-teal-solid)'
          : 'var(--chakra-colors-border-emphasized)'
      }
    }),
    menu: (provided) => ({
      ...provided,
      zIndex: 30
    }),
    menuList: (provided) => ({
      ...provided,
      backgroundColor: 'var(--chakra-colors-bg-panel)',
      borderColor: 'var(--chakra-colors-border)',
      borderWidth: '1px',
      borderRadius: 'var(--chakra-radii-lg)',
      boxShadow: 'var(--chakra-shadows-lg)',
      padding: '4px'
    }),
    option: (provided, state) => ({
      ...provided,
      borderRadius: 'var(--chakra-radii-md)',
      fontSize: 'var(--chakra-font-sizes-sm)',
      backgroundColor: state.isSelected
        ? 'var(--chakra-colors-teal-subtle)'
        : state.isFocused
          ? 'var(--chakra-colors-bg-subtle)'
          : 'transparent',
      color: state.isSelected
        ? 'var(--chakra-colors-teal-fg)'
        : 'var(--chakra-colors-fg)',
      fontWeight: state.isSelected ? 600 : 400
    })
  }
}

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

  const syntaxSelectStyles = useMemo(() => buildSelectStyles<string>(), [])
  const expirationSelectStyles = useMemo(() => buildSelectStyles<number>(), [])

  const [isPreview, setPreview] = useState(false)
  const [copied, setCopied] = useState(false)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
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

  const currentSyntaxLabel = useMemo(() => {
    const matched = syntaxOptions.find((o) => o.value === currentSyntax)
    return matched ? matched.label : currentSyntax
  }, [syntaxOptions, currentSyntax])

  const lineCount = useMemo(() => {
    if (!currentContent.trim()) return 0
    return currentContent.split('\n').length
  }, [currentContent])

  const isOverLimit = currentContent.length > MAX_CONTENT_LENGTH
  const previewKey = `${currentSyntax}:${deferredContent}`
  const contentPreview =
    previewState.key === previewKey ? previewState.html : 'Rendering...'

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!isPreview) return
    if (!deferredContent.trim()) return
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

  const handleCopyPreview = useCallback(async () => {
    if (!currentContent) return
    try {
      await navigator.clipboard?.writeText(currentContent)
      setCopied(true)
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }, [currentContent])

  const isCard = variant === 'card'

  const formContent = (
    <form
      className={classNames(!isCard && props.className)}
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <SimpleGrid
        columns={{ base: 1, md: 3 }}
        gap="4"
        p={isCard ? { base: 4, sm: 6 } : 0}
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
                  h="10"
                  bg="bg.canvas"
                  borderColor="border"
                  rounded="lg"
                  _hover={{ borderColor: 'border.emphasized' }}
                  _focusVisible={{
                    borderColor: 'teal.solid',
                    boxShadow: '0 0 0 1px var(--chakra-colors-teal-solid)'
                  }}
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
                  chakraStyles={syntaxSelectStyles}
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
                  chakraStyles={expirationSelectStyles}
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
      </SimpleGrid>

      {isCard && <Separator borderColor="border" />}

      <Box p={isCard ? { base: 4, sm: 6 } : 0} mt={isCard ? 0 : 4}>
        <Flex
          mb="3"
          wrap="wrap"
          align="center"
          justify="space-between"
          gap="2.5"
        >
          <chakra.label
            htmlFor="snippet-content-textarea"
            fontSize="sm"
            fontWeight="medium"
            color="fg"
          >
            {t('components.code_form.form.content.label')}
          </chakra.label>

          <Flex align="center" gap="3" wrap="wrap">
            <Text
              fontSize="xs"
              fontFamily="mono"
              fontVariantNumeric="tabular-nums"
              color={isOverLimit ? 'fg.error' : 'fg.muted'}
              fontWeight={isOverLimit ? 'semibold' : 'normal'}
            >
              {t('components.code_form.form.content.characters', {
                count: currentContent.length,
                max: MAX_CONTENT_LENGTH
              })}
            </Text>

            <SegmentGroup.Root
              size="sm"
              value={isPreview ? 'preview' : 'edit'}
              onValueChange={(details) => {
                const nextPreview = details.value === 'preview'
                setPreview(nextPreview)
                if (!nextPreview) {
                  requestAnimationFrame(() => contentRef.current?.focus())
                }
              }}
              bg="bg.subtle"
              borderWidth="1px"
              borderColor="border"
              rounded="lg"
              p="0.5"
            >
              <SegmentGroup.Indicator bg="bg.panel" rounded="md" shadow="xs" />
              <SegmentGroup.Item value="edit" cursor="pointer" px="2.5">
                <SegmentGroup.ItemText
                  display="inline-flex"
                  alignItems="center"
                  gap="1.5"
                  fontSize="xs"
                >
                  <HiOutlinePencil className="h-3.5 w-3.5" aria-hidden />
                  <span>{t('components.code_form.form.actions.edit')}</span>
                </SegmentGroup.ItemText>
                <SegmentGroup.ItemHiddenInput />
              </SegmentGroup.Item>
              <SegmentGroup.Item value="preview" cursor="pointer" px="2.5">
                <SegmentGroup.ItemText
                  display="inline-flex"
                  alignItems="center"
                  gap="1.5"
                  fontSize="xs"
                >
                  <HiOutlineEye className="h-3.5 w-3.5" aria-hidden />
                  <span>{t('components.code_form.form.actions.preview')}</span>
                </SegmentGroup.ItemText>
                <SegmentGroup.ItemHiddenInput />
              </SegmentGroup.Item>
            </SegmentGroup.Root>
          </Flex>
        </Flex>

        <form.Field name="content">
          {(field) => {
            const errorText = getFieldError(
              field.state.meta.errors,
              serverFieldErrors?.content,
              t
            )
            return (
              <Field invalid={!!errorText} errorText={errorText}>
                <Box
                  asChild
                  hidden={!isPreview}
                  w="full"
                  minH="340px"
                  rounded="lg"
                  borderWidth="1px"
                  borderColor="border"
                  bg="bg.canvas"
                  overflow="hidden"
                  className={styles['preview-box']}
                  data-testid="snippet-preview-card"
                  data-copied={copied ? 'true' : undefined}
                >
                  <m.div
                    initial={false}
                    animate={
                      isPreview ? { opacity: 1, y: 0 } : { opacity: 0, y: 4 }
                    }
                    transition={MOTION_ENTER}
                  >
                    <Flex
                      align="center"
                      justify="space-between"
                      gap="2.5"
                      minH="38px"
                      px="3.5"
                      py="1.5"
                      borderBottomWidth="1px"
                      borderColor="border"
                      bg="bg.subtle"
                      fontSize="xs"
                      color="fg.muted"
                      data-testid="snippet-preview-header"
                    >
                      <Text
                        as="span"
                        fontFamily="mono"
                        fontWeight="medium"
                        color="fg.muted"
                        data-testid="preview-lang-label"
                      >
                        {currentSyntaxLabel}
                      </Text>

                      <div className={styles['preview-action-slot']}>
                        <Text
                          as="span"
                          fontFamily="mono"
                          fontSize="xs"
                          color="fg.subtle"
                          className={styles['preview-lines']}
                          data-testid="preview-line-count"
                        >
                          {t('components.code_form.form.content.lines', {
                            count: lineCount
                          })}
                        </Text>

                        <button
                          type="button"
                          className={styles['preview-copy']}
                          data-testid="preview-copy-button"
                          onClick={() => void handleCopyPreview()}
                          disabled={!currentContent}
                        >
                          <AnimatePresence mode="wait" initial={false}>
                            <m.span
                              key={copied ? 'copied' : 'copy'}
                              className="inline-flex items-center"
                              initial={{ opacity: 0, scale: 0.75 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.75 }}
                              transition={MOTION_MICRO}
                            >
                              {copied ? (
                                <HiOutlineCheck
                                  className="h-3.5 w-3.5"
                                  aria-hidden
                                />
                              ) : (
                                <HiOutlineClipboardDocument
                                  className="h-3.5 w-3.5"
                                  aria-hidden
                                />
                              )}
                            </m.span>
                          </AnimatePresence>
                          <span>
                            {copied
                              ? t('components.code_form.form.actions.copied')
                              : t('components.code_form.form.actions.copy')}
                          </span>
                        </button>
                      </div>
                    </Flex>

                    {!currentContent.trim() ? (
                      <Flex
                        align="center"
                        justify="center"
                        minH="300px"
                        px="5"
                        py="12"
                        textAlign="center"
                        color="fg.subtle"
                        fontSize="sm"
                      >
                        {t('components.code_form.form.content.empty_preview')}
                      </Flex>
                    ) : (
                      <Box
                        px="4"
                        py="3.5"
                        minH="300px"
                        maxH="460px"
                        overflow="auto"
                        lineHeight="tall"
                        className="font-code text-sm"
                        dangerouslySetInnerHTML={{ __html: contentPreview }}
                      />
                    )}
                  </m.div>
                </Box>

                <m.div
                  initial={false}
                  animate={
                    isPreview ? { opacity: 0, y: 4 } : { opacity: 1, y: 0 }
                  }
                  transition={MOTION_ENTER}
                  className={classNames('w-full', isPreview && 'hidden')}
                >
                  <Textarea
                    id="snippet-content-textarea"
                    ref={contentRef}
                    className="font-code text-sm leading-relaxed"
                    name={field.name}
                    aria-label={t('components.code_form.form.content.label')}
                    placeholder={t(
                      'components.code_form.form.content.placeholder'
                    )}
                    bg="bg.canvas"
                    borderColor="border"
                    rounded="lg"
                    p="4"
                    minH="340px"
                    _hover={{ borderColor: 'border.emphasized' }}
                    _focusVisible={{
                      borderColor: 'teal.solid',
                      boxShadow: '0 0 0 1px var(--chakra-colors-teal-solid)'
                    }}
                    spellCheck={false}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    resize="vertical"
                  />
                </m.div>
              </Field>
            )
          }}
        </form.Field>
      </Box>

      <Flex
        justify="flex-end"
        align="center"
        gap="2.5"
        px={isCard ? { base: 4, sm: 6 } : 0}
        py={isCard ? 4 : 0}
        mt={isCard ? 0 : 4}
        borderTopWidth={isCard ? '1px' : 0}
        borderColor="border"
        bg={isCard ? 'bg.panel' : 'transparent'}
      >
        <Button
          type="button"
          variant="outline"
          colorPalette={isPreview ? 'teal' : 'gray'}
          rounded="lg"
          onClick={() => {
            setPreview((s) => {
              const next = !s
              if (!next) {
                requestAnimationFrame(() => contentRef.current?.focus())
              }
              return next
            })
          }}
        >
          {isPreview ? (
            <HiOutlinePencil className="h-4 w-4" aria-hidden />
          ) : (
            <HiOutlineEye className="h-4 w-4" aria-hidden />
          )}
          {isPreview
            ? t('components.code_form.form.actions.back_to_edit')
            : t('components.code_form.form.actions.preview')}
        </Button>

        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => {
            const loading = isSubmitting || isPending
            return (
              <Button
                colorPalette="teal"
                variant="solid"
                rounded="lg"
                px="5"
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
    </form>
  )

  if (!isCard) {
    return formContent
  }

  return (
    <Card.Root
      variant="outline"
      bg="bg.panel"
      borderColor="border"
      rounded="xl"
      shadow="xs"
      overflow="hidden"
      className={props.className}
    >
      {formContent}
    </Card.Root>
  )
}
