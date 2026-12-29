'use client'
import { useContentCaptcha } from '@/components/captcha/content'

import {
  createCommentAction,
  listPasteMentionCandidatesAction,
  updateCommentAction
} from '@/actions/comments'
import { toaster } from '@/components/ui/toaster'
import { emoji, mentionToken, MAX_COMMENT_LENGTH } from '@/libs/comments/shared'
import type {
  Candidate,
  LineRange,
  CommentableFileSummary,
  CommentItem
} from '@/libs/comments/types'
import {
  Box,
  Button,
  Flex,
  IconButton,
  Stack,
  Text,
  Textarea
} from '@chakra-ui/react'
import { TaskList, TaskItem } from '@tiptap/extension-list'
import { TableKit } from '@tiptap/extension-table'
import { Placeholder } from '@tiptap/extensions'
import { Markdown } from '@tiptap/markdown'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useTranslations } from 'next-intl'
import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type KeyboardEvent
} from 'react'
import {
  HiOutlineAtSymbol,
  HiOutlineBold,
  HiOutlineCodeBracket,
  HiOutlineFaceSmile,
  HiOutlineItalic,
  HiOutlineListBullet,
  HiOutlineStrikethrough,
  HiOutlineTableCells,
  HiOutlineQueueList
} from 'react-icons/hi2'
import styles from './markdown.module.css'

interface Props {
  pasteId: string
  initial: string
  replyId?: string
  edit?: CommentItem
  file?: CommentableFileSummary
  lines?: LineRange
  revision: number
  onDone: () => void
}
interface Range {
  from: number
  to: number
  query: string
}

export function mentionRange(before: string, to: number): Range | null {
  const match = before.match(/(?:^|[\s(])@([\p{L}\p{M}\p{N}_-]{0,64})$/u)
  return match ? { query: match[1], from: to - match[1].length - 1, to } : null
}

// Markdown serializers normalize delimiters, list markers and blank lines.
// Keep the original source until a rich edit. Inspect tokens before parsing so
// HTML never reaches the DOM parser and code samples can still contain tags.
export function loadMarkdown(editor: Editor, source: string) {
  if (editor.getMarkdown() === source) return true
  try {
    const parser = editor.markdown?.instance
    if (!parser) return false
    let unsupported = false
    parser.walkTokens(parser.lexer(source), (token) => {
      if (token.type === 'html' || token.type === 'image') unsupported = true
    })
    if (unsupported) return false
    return editor.commands.setContent(source, {
      contentType: 'markdown',
      emitUpdate: false,
      errorOnInvalidContent: true
    })
  } catch {
    return false
  }
}

export default function BuiltinComposerEditor({
  pasteId,
  initial,
  replyId,
  edit,
  file,
  lines,
  revision,
  onDone
}: Props) {
  'use no memo'
  const t = useTranslations('comments')
  const captcha = useContentCaptcha(
    edit
      ? { kind: 'edit', pasteId, commentId: edit.id }
      : { kind: 'comment', pasteId, replyId }
  )
  const [source, setSource] = useState(Boolean(initial))
  const [content, setContent] = useState(initial)
  const [fallback, setFallback] = useState(false)
  const [showEmoji, setEmoji] = useState(false)
  const [range, setRange] = useState<Range | null>(null)
  const [matches, setMatches] = useState<{
    query: string
    options: Candidate[]
  }>()
  const [selected, setSelected] = useState(0)
  const [pending, start] = useTransition()
  const composing = useRef(false)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const listId = useId()
  const mutation = useRef<{ key: string; id: string } | null>(null)
  const mentions = useRef(new Map<string, string>())
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        underline: false,
        link: { openOnClick: false, autolink: false }
      }),
      TaskList,
      TaskItem,
      TableKit,
      Markdown,
      Placeholder.configure({ placeholder: t('placeholder') })
    ],
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-label': t('write'),
        'aria-multiline': 'true'
      }
    },
    onUpdate: ({ editor }) => {
      setContent(editor.getMarkdown())
      detectRich(editor)
    },
    onSelectionUpdate: ({ editor }) => detectRich(editor)
  })
  function detectRich(ed: Editor) {
    if (composing.current || ed.view.composing) return
    const { $from, empty } = ed.state.selection
    setRange(
      empty
        ? mentionRange(
            $from.parent.textBetween(0, $from.parentOffset, '\n', ' '),
            $from.pos
          )
        : null
    )
  }
  function detectPlain(el: HTMLTextAreaElement) {
    if (composing.current) return
    setRange(
      el.selectionStart === el.selectionEnd
        ? mentionRange(el.value.slice(0, el.selectionStart), el.selectionStart)
        : null
    )
  }
  const query = range?.query
  useEffect(() => {
    if (query === undefined) return
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const result = await listPasteMentionCandidatesAction({
          pasteId,
          query
        })
        if (cancelled) return
        if (result?.serverError)
          toaster.create({ title: result.serverError.message, type: 'error' })
        setMatches({ query, options: result?.data ?? [] })
        setSelected(0)
      } catch {
        if (!cancelled) setMatches(undefined)
      }
    }, 220)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [pasteId, query])
  const options = matches && matches.query === query ? matches.options : []
  const expanded = !!range && options.length > 0
  const active = expanded ? listId + '-' + selected : undefined
  useEffect(() => {
    if (!editor || source) return
    const el = editor.view.dom
    el.setAttribute('aria-autocomplete', 'list')
    if (active) {
      el.setAttribute('aria-controls', listId)
      el.setAttribute('aria-activedescendant', active)
    } else {
      el.removeAttribute('aria-controls')
      el.removeAttribute('aria-activedescendant')
    }
  }, [editor, source, active, listId])

  function insert(value: string, replace?: Range) {
    if (source) {
      const el = textarea.current
      if (!el) return
      const from = replace?.from ?? el.selectionStart
      const to = replace?.to ?? el.selectionEnd
      el.setRangeText(value, from, to, 'end')
      setContent(el.value)
      el.focus()
      detectPlain(el)
    } else if (editor) {
      const { from, to } = editor.state.selection
      editor
        .chain()
        .focus()
        .insertContentAt(replace ?? { from, to }, { type: 'text', text: value })
        .run()
    }
    setEmoji(false)
  }
  function choose(person: Candidate) {
    if (!range || composing.current) return
    const token = mentionToken(person.displayName, person.userId)
    mentions.current.set(token, person.userId)
    insert(token + ' ', range)
    setRange(null)
    setMatches(undefined)
  }
  function keyDown(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing || composing.current) return
    if (e.key === 'Escape') {
      setRange(null)
      setEmoji(false)
      return
    }
    if (!expanded || !['ArrowDown', 'ArrowUp', 'Enter', 'Tab'].includes(e.key))
      return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Enter' || e.key === 'Tab') choose(options[selected])
    else
      setSelected(
        (i) =>
          (i + (e.key === 'ArrowDown' ? 1 : -1) + options.length) %
          options.length
      )
  }
  function switchMode(next: boolean) {
    if (!editor || source === next || composing.current) return
    setRange(null)
    setEmoji(false)
    if (!next && !loadMarkdown(editor, content)) {
      setFallback(true)
      return
    }
    setFallback(false)
    setSource(next)
  }
  function submit() {
    if (!captcha.ready || pending || composing.current || !content.trim())
      return
    const ids = [...mentions.current]
      .filter(([token]) => content.includes(token))
      .map(([, id]) => id)
    const mentionedUserIds = [...new Set([...ids, ...(edit?.mentions ?? [])])]
    if (ids.length > 10) {
      toaster.create({ title: t('too_many'), type: 'error' })
      return
    }
    const body = {
      pasteId,
      content,
      mentionedUserIds: mentionedUserIds.slice(0, 10)
    }
    const key = JSON.stringify([body, replyId, file, revision, lines])
    if (mutation.current?.key !== key)
      mutation.current = { key, id: crypto.randomUUID() }
    const clientMutationId = mutation.current.id
    start(async () => {
      try {
        const result = edit
          ? await updateCommentAction({
              captcha: captcha.proof,
              ...body,
              commentId: edit.id,
              expectedVersion: edit.version
            })
          : await createCommentAction({
              captcha: captcha.proof,
              ...body,
              ...lines,
              replyToCommentId: replyId,
              clientMutationId,
              targetFileId: file?.fileId,
              targetRevision: file ? revision : undefined,
              targetFilename: file?.filename
            })
        if (!result?.data) {
          captcha.refresh()
          toaster.create({
            title: result?.serverError?.message ?? t('failed'),
            type: 'error'
          })
          return
        }
        toaster.create({ title: t(edit ? 'saved' : 'posted'), type: 'success' })
        onDone()
      } catch {
        captcha.refresh()
        toaster.create({ title: t('failed'), type: 'error' })
      }
    })
  }
  const tools = [
    ['bold', HiOutlineBold, () => editor?.chain().focus().toggleBold().run()],
    [
      'italic',
      HiOutlineItalic,
      () => editor?.chain().focus().toggleItalic().run()
    ],
    [
      'strike',
      HiOutlineStrikethrough,
      () => editor?.chain().focus().toggleStrike().run()
    ],
    [
      'list',
      HiOutlineListBullet,
      () => editor?.chain().focus().toggleBulletList().run()
    ],
    [
      'tasks',
      HiOutlineQueueList,
      () => editor?.chain().focus().toggleTaskList().run()
    ],
    [
      'code',
      HiOutlineCodeBracket,
      () => editor?.chain().focus().toggleCodeBlock().run()
    ],
    [
      'table',
      HiOutlineTableCells,
      () =>
        editor
          ?.chain()
          .focus()
          .insertTable({ rows: 3, cols: 2, withHeaderRow: true })
          .run()
    ]
  ] as const
  return (
    <Stack
      gap="2"
      minW="0"
      onKeyDownCapture={keyDown}
      onCompositionStart={() => {
        composing.current = true
        setRange(null)
      }}
      onCompositionEnd={() => {
        composing.current = false
        requestAnimationFrame(() => {
          if (source && textarea.current) detectPlain(textarea.current)
          else if (editor && !editor.isDestroyed) detectRich(editor)
        })
      }}
    >
      <Flex
        gap="0.5"
        wrap="wrap"
        align="center"
        w="fit-content"
        p="0.5"
        rounded="lg"
        bg="bg.subtle"
        borderWidth="1px"
        borderColor="border"
      >
        {[false, true].map((mode) => (
          <Button
            key={String(mode)}
            size="xs"
            rounded="md"
            aria-pressed={source === mode}
            colorPalette={source === mode ? 'teal' : 'gray'}
            variant={source === mode ? 'subtle' : 'ghost'}
            color={source === mode ? 'teal.fg' : 'fg.muted'}
            _hover={source === mode ? undefined : { color: 'fg' }}
            onClick={() => switchMode(mode)}
          >
            {t(mode ? 'source' : 'rich')}
          </Button>
        ))}
      </Flex>
      {fallback && (
        <Text role="status" fontSize="xs" color="fg.warning">
          {t('fallback')}
        </Text>
      )}
      <Box
        bg="bg"
        borderWidth="1px"
        borderColor="border.emphasized"
        rounded="lg"
        minW="0"
        transition="border-color 120ms ease, box-shadow 120ms ease"
        _focusWithin={{
          borderColor: 'teal.focusRing',
          boxShadow:
            '0 0 0 1px var(--chakra-colors-teal-focus-ring), 0 0 0 3px color-mix(in srgb, var(--chakra-colors-teal-focus-ring) 22%, transparent)'
        }}
      >
        <Flex
          gap="1"
          wrap="wrap"
          px="2"
          py="1.5"
          bg="bg.subtle"
          borderBottomWidth="1px"
          borderColor="border"
          borderTopRadius="lg"
          onMouseDown={(e) => e.preventDefault()}
        >
          {!source &&
            tools.map(([label, Icon, run]) => (
              <IconButton
                key={label}
                size="xs"
                variant="ghost"
                colorPalette="gray"
                color="fg.muted"
                _hover={{ color: 'fg', bg: 'bg' }}
                title={t(label)}
                aria-label={t(label)}
                onClick={run}
              >
                <Icon />
              </IconButton>
            ))}
          <IconButton
            size="xs"
            variant={showEmoji ? 'subtle' : 'ghost'}
            colorPalette={showEmoji ? 'teal' : 'gray'}
            color={showEmoji ? 'teal.fg' : 'fg.muted'}
            _hover={showEmoji ? undefined : { color: 'fg', bg: 'bg' }}
            title={t('emoji')}
            aria-label={t('emoji')}
            aria-expanded={showEmoji}
            onClick={() => {
              setRange(null)
              setEmoji(!showEmoji)
            }}
          >
            <HiOutlineFaceSmile />
          </IconButton>
          <IconButton
            size="xs"
            variant="ghost"
            colorPalette="gray"
            color="fg.muted"
            _hover={{ color: 'fg', bg: 'bg' }}
            aria-label={t('mention')}
            title={t('mention')}
            onClick={() => insert('@')}
          >
            <HiOutlineAtSymbol />
          </IconButton>
        </Flex>
        {showEmoji && (
          <Flex
            wrap="wrap"
            gap="1"
            px="2"
            py="1.5"
            bg="bg.subtle/50"
            borderBottomWidth="1px"
            borderColor="border"
            onMouseDown={(e) => e.preventDefault()}
          >
            {Object.entries(emoji).map(([name, value]) => (
              <Button
                size="xs"
                variant="ghost"
                colorPalette="gray"
                key={name}
                title={name}
                onClick={() => insert(value)}
              >
                {value}
              </Button>
            ))}
          </Flex>
        )}
        {source && (
          <Textarea
            ref={textarea}
            aria-label={t('source')}
            aria-autocomplete="list"
            aria-controls={expanded ? listId : undefined}
            aria-activedescendant={active}
            border="none"
            bg="transparent"
            _focusVisible={{ outline: 'none', boxShadow: 'none' }}
            minH={lines || replyId ? '5rem' : '9rem'}
            fontFamily="mono"
            fontSize="sm"
            p="3"
            value={content}
            placeholder={t('placeholder')}
            onChange={(e) => {
              setContent(e.target.value)
              detectPlain(e.target)
            }}
            onSelect={(e) => detectPlain(e.currentTarget)}
          />
        )}
        <Box
          hidden={source}
          className={styles.body}
          data-compact={lines || replyId ? '' : undefined}
        >
          <EditorContent editor={editor} />
        </Box>
        {expanded && (
          <Stack
            gap="1"
            id={listId}
            role="listbox"
            aria-label={t('mention')}
            p="2"
            bg="bg.panel"
            borderTopWidth="1px"
            borderColor="border"
            borderBottomRadius="lg"
          >
            {options.map((o, i) => (
              <Button
                key={o.userId}
                id={listId + '-' + i}
                role="option"
                aria-selected={i === selected}
                colorPalette={i === selected ? 'teal' : 'gray'}
                variant={i === selected ? 'subtle' : 'ghost'}
                size="sm"
                justifyContent="start"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(o)}
              >
                <Text truncate>{o.displayName}</Text>
                <Text fontFamily="mono" fontSize="xs" color="fg.muted">
                  #{o.shortPublicId}
                </Text>
                <Text fontSize="xs" color="fg.muted" ms="auto">
                  {t(o.roleTag)}
                </Text>
              </Button>
            ))}
          </Stack>
        )}
      </Box>
      {captcha.widget}
      <Flex justify="space-between" align="center" wrap="wrap" gap="2">
        <Text
          color={content.length > MAX_COMMENT_LENGTH ? 'fg.error' : 'fg.muted'}
          fontSize="xs"
        >
          {content.length} / {MAX_COMMENT_LENGTH}
        </Text>
        <Button
          size="sm"
          colorPalette="teal"
          variant="solid"
          onClick={submit}
          loading={pending}
          disabled={
            !captcha.ready ||
            !content.trim() ||
            content.length > MAX_COMMENT_LENGTH
          }
        >
          {t(edit ? 'save' : 'post')}
        </Button>
      </Flex>
    </Stack>
  )
}
