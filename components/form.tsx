'use client'
import { useContentCaptcha } from '@/components/captcha/content'

import {
  createGistAction,
  renderPastePreviewAction,
  submitPasteNormalAction
} from '@/actions/paste'
import {
  clearDraft,
  DRAFT_DEBOUNCE_MS,
  formatDraftTime,
  hasMeaningfulDraft,
  primaryFile,
  readDraft,
  writeDraft,
  type WorkbenchMode
} from '@/libs/draft'
import { MOTION_ENTER, MOTION_MICRO, MOTION_SPRING } from '@/libs/motion'
import { getShikiAllSupportedLanguages } from '@/libs/shiki/languages'
import { getFieldError } from '@/libs/validation/messages'
import {
  CreateGistFormSchema,
  GistFilesSchema,
  CreateNormalSnippetClientFormSchema,
  MAX_COMMIT_MESSAGE_LENGTH,
  MAX_CONTENT_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH
} from '@/libs/validation/paste'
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
  HiOutlineBolt,
  HiOutlineCheck,
  HiOutlineClipboardDocument,
  HiOutlineCodeBracketSquare,
  HiOutlineEye,
  HiOutlineMinus,
  HiOutlinePencil,
  HiOutlinePlus
} from 'react-icons/hi2'
import { GistFilesEditor } from './gist-files'
import styles from './form.module.css'
import { Button } from './ui/button'
import { Field } from './ui/field'
import { Tag } from './ui/tag'
import { toaster } from './ui/toaster'

type Props = {
  defaultNickname?: string
  isAuthenticated?: boolean
  initialMode?: WorkbenchMode
  enableDraftPersistence?: boolean
  className?: string
  variant?: 'card' | 'plain'
  onChallengeActive?: (active: boolean) => void
  onSuccess?: (pasteID: string) => void // If it exists, it prevents auto redirect and calls onSuccess instead.
}

type SelectOption<T> = {
  label: string
  value: T
}

type DraftStatus = {
  kind: 'saved' | 'restored'
  savedAt: number
} | null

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
        ? 'var(--chakra-colors-teal-focus-ring)'
        : 'var(--chakra-colors-border)',
      backgroundColor: 'var(--chakra-colors-bg-canvas)',
      boxShadow: state.isFocused
        ? '0 0 0 1px var(--chakra-colors-teal-focus-ring), 0 0 0 3px color-mix(in srgb, var(--chakra-colors-teal-focus-ring) 22%, transparent)'
        : 'none',
      _hover: {
        borderColor: state.isFocused
          ? 'var(--chakra-colors-teal-focus-ring)'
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
  const {
    variant = 'card',
    isAuthenticated = false,
    initialMode = 'quick',
    enableDraftPersistence = variant === 'card'
  } = props
  const t = useTranslations()

  const resolvedInitialMode: WorkbenchMode =
    isAuthenticated && initialMode === 'gist' ? 'gist' : 'quick'

  const [mode, setMode] = useState<WorkbenchMode>(resolvedInitialMode)
  const [inlineMetaOpen, setInlineMetaOpen] = useState(false)
  const [inlineMetaOverflowVisible, setInlineMetaOverflowVisible] =
    useState(false)
  const [modeFeedback, setModeFeedback] = useState<string | null>(null)
  const [draftStatus, setDraftStatus] = useState<DraftStatus>(null)
  const [isPreview, setPreview] = useState(false)
  const [copied, setCopied] = useState(false)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const modeFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  )
  const restoredValues = useRef<unknown>(null)
  const draftHydratedRef = useRef(false)
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const userTouchedExpirationRef = useRef(false)

  const [previewState, setPreviewState] = useState<{
    key: string
    html: string
  }>({ key: '', html: '' })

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

  const clearPersistedDraft = useCallback(() => {
    if (draftTimerRef.current) {
      clearTimeout(draftTimerRef.current)
      draftTimerRef.current = null
    }
    if (enableDraftPersistence) {
      clearDraft()
    }
    setDraftStatus(null)
  }, [enableDraftPersistence])

  const handleActionError = useCallback(
    ({
      error
    }: {
      error: {
        serverError?: { message?: string }
        validationErrors?: unknown
      }
    }) => {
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
    },
    [t]
  )

  const resetFormAfterSubmitRef = useRef<() => void>(() => {})

  function onQuickSaved() {
    if (enableDraftPersistence && form.state.values.files.length > 1) {
      const { poster, title, description, files, expiration, commitMessage } =
        form.state.values
      if (draftTimerRef.current) {
        clearTimeout(draftTimerRef.current)
        draftTimerRef.current = null
      }
      writeDraft({
        poster,
        title,
        description,
        files,
        expiration,
        commitMessage,
        mode: 'gist'
      })
      return
    }
    resetFormAfterSubmitRef.current()
  }
  const {
    executeAsync: executeNormalAsync,
    isPending: isNormalPending,
    result: normalResult
  } = useAction(submitPasteNormalAction, {
    onSuccess({ data }) {
      onQuickSaved()
      if (props.onSuccess && data?.id) {
        props.onSuccess(data.id)
      }
    },
    onNavigation() {
      onQuickSaved()
    },
    onError: handleActionError
  })

  const {
    executeAsync: executeGistAsync,
    isPending: isGistPending,
    result: gistResult
  } = useAction(createGistAction, {
    onSuccess({ data }) {
      resetFormAfterSubmitRef.current()
      if (props.onSuccess && data?.id) {
        props.onSuccess(data.id)
      }
    },
    onNavigation() {
      resetFormAfterSubmitRef.current()
    },
    onError: handleActionError
  })

  const isPending = isNormalPending || isGistPending
  const isGistMode = isAuthenticated && mode === 'gist'
  const captcha = useContentCaptcha(
    isGistMode ? { kind: 'gist' } : { kind: 'snippet' }
  )
  const { onChallengeActive } = props
  useEffect(() => {
    if (!captcha.required) return
    onChallengeActive?.(true)
    return () => onChallengeActive?.(false)
  }, [captcha.required, onChallengeActive])

  const form = useForm({
    defaultValues: {
      poster: props.defaultNickname || '',
      title: '',
      description: '',
      files: [primaryFile()],
      expiration: resolvedInitialMode === 'gist' ? -1 : 60 * 30,
      commitMessage: '',
      redirect: !props.onSuccess
    },
    validators: {
      onSubmit: ({ value }) => {
        const schema = isGistMode
          ? CreateGistFormSchema
          : CreateNormalSnippetClientFormSchema
        const parsed = schema.safeParse(
          isGistMode ? value : { ...value, ...value.files[0] }
        )
        if (parsed.success) return undefined

        const fieldErrors: Record<string, string> = {}
        for (const issue of parsed.error.issues) {
          const fieldName = String(issue.path[0] ?? '')
          if (fieldName && !fieldErrors[fieldName]) {
            fieldErrors[
              fieldName === 'content' || fieldName === 'syntax'
                ? 'files[0].' + fieldName
                : fieldName
            ] = issue.message
          }
        }
        return { fields: fieldErrors }
      }
    },
    onSubmit: async ({ value }) => {
      if (!captcha.ready) return
      try {
        if (isGistMode) {
          await executeGistAsync({
            captcha: captcha.proof,
            poster: value.poster.trim() || undefined,
            title: value.title.trim() || undefined,
            description: value.description.trim() || undefined,
            files: value.files,
            expiration: value.expiration,
            commitMessage: value.commitMessage.trim() || undefined,
            redirect: !props.onSuccess
          })
          return
        }

        const trimmedTitle = value.title.trim()
        const trimmedDescription = value.description.trim()
        await executeNormalAsync({
          captcha: captcha.proof,
          poster: value.poster,
          syntax: value.files[0].syntax,
          expiration: value.expiration,
          content: value.files[0].content,
          redirect: !props.onSuccess,
          ...(trimmedTitle ? { title: trimmedTitle } : {}),
          ...(trimmedDescription ? { description: trimmedDescription } : {})
        })
      } finally {
        captcha.refresh()
      }
    }
  })

  const resetFormAfterSubmit = useCallback(() => {
    clearPersistedDraft()
    userTouchedExpirationRef.current = false
    setPreview(false)
    setPreviewState({ key: '', html: '' })
    setInlineMetaOpen(false)
    setInlineMetaOverflowVisible(false)
    setModeFeedback(null)
    setMode(resolvedInitialMode)
    form.reset()
    form.setFieldValue('poster', props.defaultNickname || '')
    form.setFieldValue('title', '')
    form.setFieldValue('description', '')
    form.setFieldValue('commitMessage', '')
    form.setFieldValue(
      'expiration',
      resolvedInitialMode === 'gist' ? -1 : 60 * 30
    )
    form.setFieldValue('files', [primaryFile()])
    restoredValues.current = form.state.values
  }, [clearPersistedDraft, form, props.defaultNickname, resolvedInitialMode])

  useEffect(() => {
    resetFormAfterSubmitRef.current = resetFormAfterSubmit
  }, [resetFormAfterSubmit])

  const serverFieldErrors = (isGistMode ? gistResult : normalResult)
    .validationErrors?.fieldErrors as
    Record<string, string[] | undefined> | undefined

  const contentRef = useRef<HTMLTextAreaElement>(null)
  const titleInputRef = useRef<HTMLInputElement>(null)
  const previewSeqRef = useRef(0)

  const formValues = useStore(form.store, (state) => state.values)
  const currentContent = formValues.files[0].content
  const deferredContent = useDeferredValue(currentContent)
  const currentSyntax = formValues.files[0].syntax || 'text'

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

  // Hydrate persisted draft from localStorage on mount (SSR-safe, async frame to avoid cascading effect render)
  useEffect(() => {
    if (!enableDraftPersistence) {
      draftHydratedRef.current = true
      return
    }
    const frameId = requestAnimationFrame(() => {
      const stored = readDraft()
      if (stored && hasMeaningfulDraft(stored)) {
        if (stored.poster) form.setFieldValue('poster', stored.poster)
        if (stored.title) form.setFieldValue('title', stored.title)
        if (stored.description)
          form.setFieldValue('description', stored.description)
        form.setFieldValue('files', stored.files)
        form.setFieldValue('expiration', stored.expiration)
        if (stored.commitMessage)
          form.setFieldValue('commitMessage', stored.commitMessage)

        if (stored.title || stored.description) {
          setInlineMetaOpen(true)
        }
        if (
          isAuthenticated &&
          props.initialMode === undefined &&
          stored.mode === 'gist'
        ) {
          setMode('gist')
        }
        restoredValues.current = form.state.values
        setDraftStatus({ kind: 'restored', savedAt: stored.savedAt })
      }
      draftHydratedRef.current = true
    })
    return () => cancelAnimationFrame(frameId)
  }, [enableDraftPersistence, form, isAuthenticated, props.initialMode])

  // Debounced localStorage draft persistence (300ms)
  useEffect(() => {
    if (!enableDraftPersistence || !draftHydratedRef.current) return

    if (draftTimerRef.current) {
      clearTimeout(draftTimerRef.current)
      draftTimerRef.current = null
    }

    if (restoredValues.current === formValues) {
      restoredValues.current = null
      return
    }
    if (!hasMeaningfulDraft(formValues)) {
      return
    }

    draftTimerRef.current = setTimeout(() => {
      const liveValues = form.state.values
      if (!hasMeaningfulDraft(liveValues)) {
        return
      }
      const saved = writeDraft({
        mode: isGistMode ? 'gist' : 'quick',
        poster: liveValues.poster,
        title: liveValues.title,
        description: liveValues.description,
        files: liveValues.files,
        expiration: liveValues.expiration,
        commitMessage: liveValues.commitMessage
      })
      if (saved) {
        setDraftStatus({ kind: 'saved', savedAt: saved.savedAt })
      }
    }, DRAFT_DEBOUNCE_MS)

    return () => {
      if (draftTimerRef.current) {
        clearTimeout(draftTimerRef.current)
      }
    }
  }, [enableDraftPersistence, form, formValues, isGistMode])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      if (modeFeedbackTimerRef.current)
        clearTimeout(modeFeedbackTimerRef.current)
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!isPreview) return
    if (isGistMode) return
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
  }, [isPreview, isGistMode, deferredContent, currentSyntax])

  const handleModeChange = useCallback(
    (nextMode: WorkbenchMode) => {
      if (!isAuthenticated || nextMode === mode) return
      setPreview(false)
      setMode(nextMode)

      if (!userTouchedExpirationRef.current) {
        if (nextMode === 'gist' && formValues.expiration === 60 * 30) {
          form.setFieldValue('expiration', -1)
        } else if (nextMode === 'quick' && formValues.expiration === -1) {
          form.setFieldValue('expiration', 60 * 30)
        }
      }

      if (
        nextMode === 'quick' &&
        (formValues.title.trim() || formValues.description.trim())
      ) {
        setInlineMetaOpen(true)
      }

      if (currentContent.length > 0) {
        setModeFeedback(
          t('components.code_form.mode.preserved', {
            count: currentContent.length
          })
        )
        if (modeFeedbackTimerRef.current) {
          clearTimeout(modeFeedbackTimerRef.current)
        }
        modeFeedbackTimerRef.current = setTimeout(
          () => setModeFeedback(null),
          1800
        )
      }
    },
    [
      form,
      currentContent.length,
      formValues.description,
      formValues.expiration,
      formValues.title,
      isAuthenticated,
      mode,
      t
    ]
  )

  const handleClearDraft = useCallback(() => {
    clearPersistedDraft()
    form.setFieldValue('title', '')
    form.setFieldValue('description', '')
    form.setFieldValue('commitMessage', '')
    form.setFieldValue('files', [primaryFile()])
    toaster.create({
      title: t('components.code_form.form.draft.cleared_title'),
      type: 'info'
    })
  }, [clearPersistedDraft, form, t])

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
      {/* Authenticated-only Dual-Mode Switcher (hidden completely for guests) */}
      {isAuthenticated && (
        <Flex
          align="center"
          justify="space-between"
          wrap="wrap"
          gap="3"
          px={isCard ? { base: 4, sm: 6 } : 0}
          py={isCard ? 3 : 2}
          mb={isCard ? 0 : 4}
          bg={isCard ? 'bg.subtle' : 'transparent'}
          borderBottomWidth="1px"
          borderColor="border"
          data-testid="workbench-mode-bar"
        >
          <Flex
            role="tablist"
            aria-label="Workbench mode"
            display="inline-flex"
            align="center"
            gap="1"
            p="1"
            rounded="lg"
            bg="bg.canvas"
            borderWidth="1px"
            borderColor="border"
          >
            {(
              [
                {
                  id: 'quick' as const,
                  label: t('components.code_form.mode.quick'),
                  icon: <HiOutlineBolt className="h-3.5 w-3.5" aria-hidden />
                },
                {
                  id: 'gist' as const,
                  label: t('components.code_form.mode.gist'),
                  icon: (
                    <HiOutlineCodeBracketSquare
                      className="h-3.5 w-3.5"
                      aria-hidden
                    />
                  )
                }
              ] as const
            ).map((item) => {
              const active = mode === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`mode-tab-${item.id}`}
                  onClick={() => handleModeChange(item.id)}
                  className={classNames(
                    'relative inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-500',
                    active
                      ? item.id === 'gist'
                        ? 'text-teal-600 dark:text-teal-300 font-semibold'
                        : 'text-foreground font-semibold'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {active && (
                    <m.span
                      layoutId="workbench-mode-pill"
                      aria-hidden="true"
                      transition={MOTION_SPRING}
                      style={{
                        position: 'absolute',
                        inset: 0,
                        borderRadius: 'var(--chakra-radii-md)',
                        backgroundColor:
                          item.id === 'gist'
                            ? 'var(--chakra-colors-teal-subtle)'
                            : 'var(--chakra-colors-bg-panel)',
                        border:
                          item.id === 'gist'
                            ? '1px solid var(--chakra-colors-teal-muted)'
                            : '1px solid var(--chakra-colors-border)',
                        pointerEvents: 'none'
                      }}
                    />
                  )}
                  <span className="relative z-[1] inline-flex items-center gap-1.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                </button>
              )
            })}
          </Flex>

          <Text
            fontSize="xs"
            color={modeFeedback ? 'teal.fg' : 'fg.subtle'}
            transition="color 150ms ease"
            data-testid="mode-switch-feedback"
          >
            {modeFeedback ?? t('components.code_form.mode.hint')}
          </Text>
        </Flex>
      )}

      {/* TOP METADATA SECTION */}
      {isGistMode ? (
        <Box
          p={isCard ? { base: 4, sm: 6 } : 0}
          data-testid="gist-metadata-section"
        >
          <SimpleGrid columns={{ base: 1, md: 2 }} gap="4">
            <form.Field name="title">
              {(field) => {
                const errorText = getFieldError(
                  field.state.meta.errors,
                  serverFieldErrors?.title,
                  t
                )
                return (
                  <Field
                    w="100%"
                    invalid={!!errorText}
                    label={t('components.code_form.form.title.gist_label')}
                    errorText={errorText}
                  >
                    <Input
                      name={field.name}
                      type="text"
                      maxLength={MAX_TITLE_LENGTH}
                      h="10"
                      bg="bg.canvas"
                      borderColor="border"
                      rounded="lg"
                      placeholder={t(
                        'components.code_form.form.title.gist_placeholder'
                      )}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                    />
                  </Field>
                )
              }}
            </form.Field>

            <form.Field name="description">
              {(field) => {
                const errorText = getFieldError(
                  field.state.meta.errors,
                  serverFieldErrors?.description,
                  t
                )
                return (
                  <Field
                    w="100%"
                    invalid={!!errorText}
                    label={t('components.code_form.form.description.label')}
                    errorText={errorText}
                  >
                    <Input
                      name={field.name}
                      type="text"
                      maxLength={MAX_DESCRIPTION_LENGTH}
                      h="10"
                      bg="bg.canvas"
                      borderColor="border"
                      rounded="lg"
                      placeholder={t(
                        'components.code_form.form.description.placeholder'
                      )}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                    />
                  </Field>
                )
              }}
            </form.Field>
          </SimpleGrid>

          <SimpleGrid columns={{ base: 1, md: 2 }} gap="4" mt="4">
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
                  >
                    <Select<SelectOption<number>, false>
                      instanceId="gist-expiration"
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
                        userTouchedExpirationRef.current = true
                        field.handleChange(option ? option.value : -1)
                      }}
                    />
                  </Field>
                )
              }}
            </form.Field>
          </SimpleGrid>
        </Box>
      ) : (
        <Box
          p={isCard ? { base: 4, sm: 6 } : 0}
          data-testid="quick-metadata-section"
        >
          <SimpleGrid columns={{ base: 1, md: 3 }} gap="4">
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
                    helperText={t(
                      'components.code_form.form.poster.helper_text'
                    )}
                  >
                    <Input
                      name={field.name}
                      type="text"
                      h="10"
                      bg="bg.canvas"
                      borderColor="border"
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

            <form.Field name="files[0].syntax">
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
                        syntaxOptions.find(
                          (o) => o.value === field.state.value
                        ) ?? null
                      }
                      onChange={(option) => {
                        field.handleChange(option?.value ?? 'text')
                        form.setFieldValue('files[0].syntaxManual', true)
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
                        userTouchedExpirationRef.current = true
                        field.handleChange(option ? option.value : -1)
                      }}
                    />
                  </Field>
                )
              }}
            </form.Field>
          </SimpleGrid>

          {/* Quiet optional inline Title / Description disclosure */}
          <Box mt="3.5" pt="3" borderTopWidth="1px" borderStyle="dashed">
            <button
              type="button"
              aria-expanded={inlineMetaOpen}
              data-testid="toggle-inline-metadata"
              onClick={() => {
                setInlineMetaOpen((prev) => {
                  const next = !prev
                  setInlineMetaOverflowVisible(false)
                  if (next) {
                    requestAnimationFrame(() => titleInputRef.current?.focus())
                  }
                  return next
                })
              }}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 -ml-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-500"
            >
              {inlineMetaOpen ? (
                <HiOutlineMinus className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <HiOutlinePlus className="h-3.5 w-3.5" aria-hidden />
              )}
              <span>
                {inlineMetaOpen
                  ? t('components.code_form.form.metadata.hide')
                  : t('components.code_form.form.metadata.add')}
              </span>
            </button>

            <AnimatePresence initial={false}>
              {inlineMetaOpen && (
                <m.div
                  key="inline-metadata-drawer"
                  data-testid="inline-metadata-drawer"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={MOTION_ENTER}
                  onAnimationComplete={() => {
                    if (inlineMetaOpen) {
                      setInlineMetaOverflowVisible(true)
                    }
                  }}
                  style={{
                    overflow: inlineMetaOverflowVisible ? 'visible' : 'hidden'
                  }}
                >
                  <SimpleGrid
                    columns={{ base: 1, md: 2 }}
                    gap="3"
                    pt="3"
                    px="1"
                    mx="-1"
                    pb="1"
                  >
                    <form.Field name="title">
                      {(field) => {
                        const errorText = getFieldError(
                          field.state.meta.errors,
                          serverFieldErrors?.title,
                          t
                        )
                        return (
                          <Field
                            w="100%"
                            invalid={!!errorText}
                            errorText={errorText}
                          >
                            <Input
                              ref={titleInputRef}
                              name={field.name}
                              type="text"
                              size="sm"
                              h="9"
                              maxLength={MAX_TITLE_LENGTH}
                              bg="bg.canvas"
                              borderColor="border"
                              rounded="lg"
                              placeholder={t(
                                'components.code_form.form.title.placeholder'
                              )}
                              aria-label={t(
                                'components.code_form.form.title.label'
                              )}
                              value={field.state.value}
                              onBlur={field.handleBlur}
                              onChange={(e) =>
                                field.handleChange(e.target.value)
                              }
                            />
                          </Field>
                        )
                      }}
                    </form.Field>

                    <form.Field name="description">
                      {(field) => {
                        const errorText = getFieldError(
                          field.state.meta.errors,
                          serverFieldErrors?.description,
                          t
                        )
                        return (
                          <Field
                            w="100%"
                            invalid={!!errorText}
                            errorText={errorText}
                          >
                            <Input
                              name={field.name}
                              type="text"
                              size="sm"
                              h="9"
                              maxLength={MAX_DESCRIPTION_LENGTH}
                              bg="bg.canvas"
                              borderColor="border"
                              rounded="lg"
                              placeholder={t(
                                'components.code_form.form.description.placeholder'
                              )}
                              aria-label={t(
                                'components.code_form.form.description.label'
                              )}
                              value={field.state.value}
                              onBlur={field.handleBlur}
                              onChange={(e) =>
                                field.handleChange(e.target.value)
                              }
                            />
                          </Field>
                        )
                      }}
                    </form.Field>
                  </SimpleGrid>
                </m.div>
              )}
            </AnimatePresence>
          </Box>
        </Box>
      )}

      {isCard && <Separator borderColor="border" />}

      <Box p={isCard ? { base: 4, sm: 6 } : 0} mt={isCard ? 0 : 4}>
        {isGistMode ? (
          <GistFilesEditor
            files={formValues.files}
            onChange={(files) => form.setFieldValue('files', files)}
            preview={isPreview}
          />
        ) : (
          <>
            {formValues.files.length > 1 && (
              <Flex
                mb="3"
                gap="2"
                align="center"
                wrap="wrap"
                color="teal.fg"
                fontSize="xs"
              >
                {t(
                  enableDraftPersistence
                    ? 'components.code_form.files.preserved'
                    : 'components.code_form.files.temporary',
                  {
                    count: formValues.files.length - 1
                  }
                )}
                {isAuthenticated && (
                  <Button
                    type="button"
                    variant="outline"
                    colorPalette="teal"
                    size="xs"
                    onClick={() => handleModeChange('gist')}
                  >
                    {t('components.code_form.mode.gist')}
                  </Button>
                )}
              </Flex>
            )}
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
                  <SegmentGroup.Indicator
                    bg="bg.panel"
                    rounded="md"
                    shadow="xs"
                  />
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
                      <span>
                        {t('components.code_form.form.actions.preview')}
                      </span>
                    </SegmentGroup.ItemText>
                    <SegmentGroup.ItemHiddenInput />
                  </SegmentGroup.Item>
                </SegmentGroup.Root>
              </Flex>
            </Flex>

            <form.Field name="files[0].content">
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
                          isPreview
                            ? { opacity: 1, y: 0 }
                            : { opacity: 0, y: 4 }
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
                                  ? t(
                                      'components.code_form.form.actions.copied'
                                    )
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
                            {t(
                              'components.code_form.form.content.empty_preview'
                            )}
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
                        aria-label={t(
                          'components.code_form.form.content.label'
                        )}
                        placeholder={t(
                          'components.code_form.form.content.placeholder'
                        )}
                        bg="bg.canvas"
                        borderColor="border"
                        rounded="lg"
                        p="4"
                        minH="340px"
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
          </>
        )}
      </Box>

      {/* Gist Mode Commit Message Strip */}
      {isGistMode && (
        <Flex
          align="flex-end"
          gap="3"
          px={isCard ? { base: 4, sm: 6 } : 0}
          py="3.5"
          mt={isCard ? 0 : 4}
          borderTopWidth="1px"
          borderColor="border"
          bg={isCard ? 'bg.subtle' : 'transparent'}
          data-testid="gist-commit-box"
        >
          <Box flex="1">
            <form.Field name="commitMessage">
              {(field) => {
                const errorText = getFieldError(
                  field.state.meta.errors,
                  serverFieldErrors?.commitMessage,
                  t
                )
                return (
                  <Field
                    w="100%"
                    invalid={!!errorText}
                    label={t('components.code_form.form.commit_message.label')}
                    errorText={errorText}
                  >
                    <Input
                      name={field.name}
                      type="text"
                      maxLength={MAX_COMMIT_MESSAGE_LENGTH}
                      h="9"
                      bg="bg.canvas"
                      borderColor="border"
                      rounded="lg"
                      placeholder={t(
                        'components.code_form.form.commit_message.placeholder'
                      )}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                    />
                  </Field>
                )
              }}
            </form.Field>
          </Box>
          <Box pb="1.5">
            <Tag colorPalette="teal" size="sm" fontFamily="mono">
              v1
            </Tag>
          </Box>
        </Flex>
      )}

      {captcha.widget}
      {/* Ultra-clean footer: whisper-quiet draft status + clear ONLY when draft exists */}
      <Flex
        justify="space-between"
        align="center"
        wrap="wrap"
        gap="3"
        px={isCard ? { base: 4, sm: 6 } : 0}
        py={isCard ? 4 : 0}
        mt={isCard ? 0 : 4}
        borderTopWidth={isCard ? '1px' : 0}
        borderColor="border"
        bg={isCard ? 'bg.panel' : 'transparent'}
      >
        <Flex align="center" gap="2" minH="5">
          {enableDraftPersistence && draftStatus && (
            <Flex
              align="center"
              gap="2"
              fontSize="xs"
              color="fg.subtle"
              data-testid="draft-status-bar"
            >
              <Box
                w="1.5"
                h="1.5"
                rounded="full"
                bg="teal.solid"
                flexShrink={0}
              />
              <Text as="span">
                {draftStatus.kind === 'restored'
                  ? t('components.code_form.form.draft.restored', {
                      time: formatDraftTime(draftStatus.savedAt)
                    })
                  : t('components.code_form.form.draft.saved', {
                      time: formatDraftTime(draftStatus.savedAt)
                    })}
              </Text>
              <button
                type="button"
                data-testid="clear-draft-button"
                onClick={handleClearDraft}
                className="rounded-sm text-xs text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500"
              >
                {t('components.code_form.form.draft.clear')}
              </button>
            </Flex>
          )}
        </Flex>

        <Flex align="center" gap="2.5">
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
                  disabled={
                    loading ||
                    !captcha.ready ||
                    (isGistMode &&
                      !GistFilesSchema.safeParse(formValues.files).success)
                  }
                  loadingText={t('components.code_form.form.submitting')}
                >
                  {isGistMode
                    ? t('components.code_form.form.actions.create_gist')
                    : t('components.code_form.form.actions.submit')}
                </Button>
              )
            }}
          </form.Subscribe>
        </Flex>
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
