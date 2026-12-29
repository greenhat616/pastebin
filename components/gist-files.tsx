'use client'

import { renderPastePreviewAction } from '@/actions/paste'
import type { DraftFile } from '@/libs/draft'
import { MOTION_ENTER } from '@/libs/motion'
import {
  defaultFilename,
  detectSyntax,
  SHIKI_SUPPORTED_LANGUAGES
} from '@/libs/shiki/languages'
import {
  GistFilesSchema,
  MAX_GIST_FILES,
  MAX_GIST_LENGTH,
  MAX_FILENAME_LENGTH,
  MAX_CONTENT_LENGTH
} from '@/libs/validation/paste'
import {
  Box,
  Button,
  Card,
  Flex,
  Input,
  NativeSelect,
  Stack,
  Text,
  Textarea
} from '@chakra-ui/react'
import { m } from 'motion/react'
import { useTranslations } from 'next-intl'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { HiOutlinePlus, HiOutlineTrash } from 'react-icons/hi2'

export function FileJumpBar({
  files,
  prefix,
  collapsed,
  openCommentCounts,
  onJump,
  children
}: {
  files: { filename: string }[]
  prefix: string
  collapsed?: ReadonlySet<number>
  openCommentCounts?: ReadonlyMap<number, number>
  onJump?: (index: number) => void
  children?: ReactNode
}) {
  const t = useTranslations('components.code_form.files')
  return (
    <Flex gap="2" align="center" wrap="wrap">
      <Flex
        role="navigation"
        aria-label={t('jump')}
        flex="1"
        minW="0"
        gap="1.5"
        overflowX="auto"
        py="1"
        px="1"
        mx="-1"
      >
        {files.map(({ filename }, i) => {
          const isCollapsed = collapsed?.has(i) ?? false
          const openCount = openCommentCounts?.get(i) ?? 0
          return (
            <Button
              type="button"
              size="xs"
              variant="outline"
              rounded="full"
              key={i}
              maxW="52"
              flexShrink="0"
              fontFamily="mono"
              title={filename}
              borderStyle={isCollapsed ? 'dashed' : undefined}
              color={isCollapsed ? 'fg.muted' : undefined}
              bg={isCollapsed ? 'bg.subtle' : undefined}
              data-collapsed={isCollapsed || undefined}
              onClick={() => {
                onJump?.(i)
                const scroll = () => {
                  const el = document.getElementById(prefix + i)
                  el?.focus({ preventScroll: true })
                  el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
                }
                if (isCollapsed) requestAnimationFrame(scroll)
                else scroll()
              }}
            >
              {openCount > 0 && (
                <Box
                  as="span"
                  w="1.5"
                  h="1.5"
                  rounded="full"
                  bg="teal.solid"
                  flexShrink="0"
                  aria-hidden="true"
                />
              )}
              <Text as="span" truncate>
                {filename || t('name', { index: i + 1 })}
              </Text>
            </Button>
          )
        })}
      </Flex>
      {children}
    </Flex>
  )
}

export function FileHighlight({
  content,
  syntax
}: {
  content: string
  syntax: string
}) {
  const [html, setHtml] = useState('')
  useEffect(() => {
    let active = true
    void renderPastePreviewAction({ content, syntax })
      .then((res) => {
        if (active && res?.data?.html) setHtml(res.data.html)
      })
      .catch(() => {
        /* Plain text remains available. */
      })
    return () => {
      active = false
    }
  }, [content, syntax])
  return html ? (
    <Box dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <Box as="pre">{content}</Box>
  )
}

export function GistFilesEditor({
  files,
  onChange,
  preview = false
}: {
  files: DraftFile[]
  onChange: (files: DraftFile[]) => void
  preview?: boolean
}) {
  const t = useTranslations()
  const f = useTranslations('components.code_form.files')
  const prefix = useId()
  const [touched, setTouched] = useState<Set<string>>(() => new Set())
  const result = GistFilesSchema.safeParse(files)
  const total = files.reduce((sum, file) => sum + file.content.length, 0)
  function addFile() {
    let i = files.length + 1
    while (
      files.some(
        (file) => file.filename.toLowerCase() === defaultFilename('text', i)
      )
    )
      i++
    const id = Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) =>
      n.toString(16).padStart(8, '0')
    ).join('')
    onChange([
      ...files,
      {
        id,
        filename: defaultFilename('text', i),
        content: '',
        syntax: 'text',
        syntaxManual: false
      }
    ])
    requestAnimationFrame(() =>
      document.getElementById(prefix + files.length + '-name')?.focus()
    )
  }
  return (
    <Stack gap="3">
      <Flex align="center" justify="space-between" wrap="wrap" gap="2">
        <Text
          fontSize="xs"
          color={total > MAX_GIST_LENGTH ? 'fg.error' : 'fg.muted'}
          fontVariantNumeric="tabular-nums"
        >
          {f('budget', {
            count: files.length,
            max: MAX_GIST_FILES,
            total,
            limit: MAX_GIST_LENGTH
          })}
        </Text>
        {!preview && (
          <Button
            type="button"
            colorPalette="teal"
            variant="outline"
            size="xs"
            disabled={files.length >= MAX_GIST_FILES}
            onClick={addFile}
          >
            <HiOutlinePlus />
            {f('add')}
          </Button>
        )}
      </Flex>
      {files.length > 1 && <FileJumpBar prefix={prefix} files={files} />}
      {files.map((file, i) => {
        const errors = result.error?.issues.filter(
          (issue) => issue.path[0] === i
        )
        const error =
          errors?.find((issue) => issue.path[1] === 'filename') ?? errors?.[0]
        const update = (patch: Partial<DraftFile>) =>
          onChange(
            files.map((item, j) => (j === i ? { ...item, ...patch } : item))
          )
        const label = f('name', { index: i + 1 })
        return (
          <m.div
            key={file.id}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={MOTION_ENTER}
          >
            <Card.Root
              variant="outline"
              rounded="lg"
              id={prefix + i}
              tabIndex={-1}
              scrollMarginTop="20"
              bg="bg.panel"
              borderColor="border"
              overflow="hidden"
              _focus={{ outline: 'none' }}
              _focusVisible={{
                outline: '2px solid',
                outlineColor: 'teal.focusRing',
                outlineOffset: '2px'
              }}
            >
              <Flex
                align="center"
                gap="2"
                wrap="wrap"
                bg="bg.subtle"
                borderBottomWidth="1px"
                p="2"
              >
                {preview ? (
                  <Text fontSize="sm" fontFamily="mono" truncate>
                    {file.filename}
                  </Text>
                ) : (
                  <>
                    <Input
                      id={prefix + i + '-name'}
                      aria-label={label}
                      placeholder={label}
                      size="sm"
                      bg="bg.panel"
                      borderColor="border"
                      rounded="md"
                      flex={{ base: '1 1 100%', sm: '1 1 10rem' }}
                      fontFamily="mono"
                      maxLength={MAX_FILENAME_LENGTH}
                      aria-invalid={error?.path[1] === 'filename'}
                      value={file.filename}
                      onChange={(e) => {
                        const filename = e.target.value
                        update({
                          filename,
                          syntax: file.syntaxManual
                            ? file.syntax
                            : detectSyntax(filename)
                        })
                      }}
                    />
                    <NativeSelect.Root
                      size="sm"
                      width={{ base: 'auto', sm: '11rem' }}
                      flex={{ base: '1', sm: '0 0 11rem' }}
                      bg="bg.panel"
                      rounded="md"
                    >
                      <NativeSelect.Field
                        aria-label={f('syntax', { index: i + 1 })}
                        value={file.syntaxManual ? file.syntax : ''}
                        onChange={(e) =>
                          update({
                            syntax:
                              e.target.value || detectSyntax(file.filename),
                            syntaxManual: !!e.target.value
                          })
                        }
                      >
                        <option value="">
                          {f('auto')} · {detectSyntax(file.filename)}
                        </option>
                        <option value="text">
                          {t('components.code_form.form.syntax.plain_text')}
                        </option>
                        {SHIKI_SUPPORTED_LANGUAGES.map((lang) => (
                          <option key={lang.id} value={lang.id}>
                            {lang.name || lang.id}
                          </option>
                        ))}
                      </NativeSelect.Field>
                      <NativeSelect.Indicator />
                    </NativeSelect.Root>
                    <Button
                      size="xs"
                      type="button"
                      variant="ghost"
                      colorPalette="red"
                      disabled={files.length === 1}
                      aria-label={f('remove', { name: file.filename || label })}
                      onClick={() => onChange(files.filter((_, j) => j !== i))}
                    >
                      <HiOutlineTrash />
                    </Button>
                  </>
                )}
              </Flex>
              {preview ? (
                <Box
                  overflow="auto"
                  px="3"
                  py="2"
                  fontFamily="mono"
                  fontSize="sm"
                >
                  <FileHighlight
                    key={file.syntax + ':' + file.content}
                    {...file}
                  />
                </Box>
              ) : (
                <Textarea
                  aria-label={f('content', { index: i + 1 })}
                  placeholder={t(
                    'components.code_form.form.content.placeholder'
                  )}
                  value={file.content}
                  onChange={(e) => update({ content: e.target.value })}
                  onBlur={() =>
                    setTouched((prev) => new Set(prev).add(file.id))
                  }
                  spellCheck={false}
                  resize="vertical"
                  fontFamily="mono"
                  lineHeight="1.6"
                  fontSize="sm"
                  border="0"
                  rounded="none"
                  px="3"
                  py="2.5"
                  minH={files.length === 1 ? '280px' : '164px'}
                  colorPalette="teal"
                  _focusVisible={{
                    outline: 'none',
                    boxShadow:
                      'inset 0 0 0 2px var(--chakra-colors-teal-focus-ring)'
                  }}
                />
              )}
              <Flex
                px="3"
                py="1.5"
                fontSize="xs"
                align="center"
                gap="2"
                color="fg.muted"
              >
                {error &&
                  (error.path[1] !== 'content' ||
                    file.content.length > 0 ||
                    touched.has(file.id)) && (
                    <Text role="alert" color="fg.error">
                      {t(error.message)}
                    </Text>
                  )}
                <Text ms="auto" flexShrink="0" fontFamily="mono">
                  {file.content.length} / {MAX_CONTENT_LENGTH}
                </Text>
              </Flex>
            </Card.Root>
          </m.div>
        )
      })}
    </Stack>
  )
}
