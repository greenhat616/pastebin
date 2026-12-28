'use client'

import {
  commitPasteRevisionAction,
  renderPastePreviewAction,
  revertPasteRevisionAction,
  upgradePasteToGistAction
} from '@/actions/paste'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Tag } from '@/components/ui/tag'
import { toaster } from '@/components/ui/toaster'
import { PasteType } from '@/enums/paste'
import type { CachedRenderedPaste, PasteRevisionDTO } from '@/libs/dal/paste'
import { computeLineDiff } from '@/libs/diff'
import { MOTION_ENTER, MOTION_SPRING } from '@/libs/motion'
import { useRouter } from '@/libs/navigation'
import {
  getDisplayNameByLanguageID,
  getShikiAllSupportedLanguages
} from '@/libs/shiki/languages'
import {
  MAX_COMMIT_MESSAGE_LENGTH,
  MAX_CONTENT_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH
} from '@/libs/validation/paste'
import { formatRelativeTime } from '@/utils/formatter'
import { classNames } from '@/utils/helper'
import {
  Box,
  Card,
  Flex,
  Input,
  SimpleGrid,
  Text,
  Textarea
} from '@chakra-ui/react'
import { Select, type ChakraStylesConfig } from 'chakra-react-select'
import { m } from 'motion/react'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  HiOutlineArrowUturnLeft,
  HiOutlineClock,
  HiOutlineCodeBracket,
  HiOutlineDocumentText,
  HiOutlineEye,
  HiOutlinePencilSquare,
  HiOutlineShare,
  HiOutlineSparkles
} from 'react-icons/hi2'
import CodePreview from './CodePreview'

type DetailTab = 'code' | 'revisions' | 'edit'

type SelectOption = {
  label: string
  value: string
}

const syntaxes = getShikiAllSupportedLanguages()

const selectStyles: ChakraStylesConfig<SelectOption, false> = {
  container: (provided) => ({ ...provided, width: '100%' }),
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
      : 'none'
  }),
  menu: (provided) => ({ ...provided, zIndex: 30 }),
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

type Props = {
  paste: CachedRenderedPaste
  revisions: PasteRevisionDTO[]
  isOwner: boolean
  locale: string
  children: React.ReactNode
}

export function DetailHeaderActions({ pasteId }: { pasteId: string }) {
  const t = useTranslations('code-preview')

  const handleShare = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toaster.create({
        title: t('feedback.share.success.title'),
        description: t('feedback.share.success.description'),
        type: 'success'
      })
    } catch (err) {
      toaster.create({
        title: t('feedback.share.fail.title'),
        description: t('feedback.share.fail.description', {
          error: err instanceof Error ? err.message : 'Unknown error'
        }),
        type: 'error'
      })
    }
  }, [t])

  return (
    <Flex align="center" gap="2" flexShrink={0}>
      <Button asChild size="xs" variant="outline" rounded="lg">
        <a
          href={`/v/${pasteId}/raw`}
          target="_blank"
          rel="noopener noreferrer"
          className="font-mono"
        >
          <HiOutlineDocumentText className="h-3.5 w-3.5" aria-hidden />
          {t('actions.raw')}
        </a>
      </Button>
      <Button
        type="button"
        size="xs"
        variant="outline"
        rounded="lg"
        onClick={() => void handleShare()}
      >
        <HiOutlineShare className="h-3.5 w-3.5" aria-hidden />
        {t('actions.share')}
      </Button>
    </Flex>
  )
}

export default function PasteDetailWorkbench({
  paste,
  revisions,
  isOwner,
  locale,
  children
}: Props) {
  const t = useTranslations('code-preview')
  const tForm = useTranslations('components.code_form.form.syntax')
  const router = useRouter()

  const isGistOrVersioned =
    paste.type === PasteType.Gist ||
    paste.currentVersion > 1 ||
    revisions.length > 0
  const showTabs = isGistOrVersioned || isOwner

  const [activeTab, setActiveTab] = useState<DetailTab>('code')
  const [selectedRevIdx, setSelectedRevIdx] = useState(0)
  const [viewingVersion, setViewingVersion] = useState<number | null>(null)
  const [snapshotHtml, setSnapshotHtml] = useState<{
    key: string
    html: string
  }>({ key: '', html: '' })
  const snapshotSeqRef = useRef(0)

  const syntaxOptions = useMemo<SelectOption[]>(
    () => [
      { label: tForm('plain_text'), value: 'text' },
      ...syntaxes.map((s) => ({ label: s.name || s.id, value: s.id }))
    ],
    [tForm]
  )

  const viewingRevision = useMemo(
    () =>
      viewingVersion === null
        ? null
        : (revisions.find((r) => r.version === viewingVersion) ?? null),
    [revisions, viewingVersion]
  )

  useEffect(() => {
    if (!viewingRevision) return
    const key = `${viewingRevision.id}:${viewingRevision.syntax}`
    if (snapshotHtml.key === key) return

    const seq = ++snapshotSeqRef.current
    void renderPastePreviewAction({
      content: viewingRevision.content,
      syntax: viewingRevision.syntax || 'text'
    })
      .then((res) => {
        if (seq !== snapshotSeqRef.current) return
        if (res?.data?.html) {
          setSnapshotHtml({ key, html: res.data.html })
        }
      })
      .catch(() => {
        // fallback to plain <pre> rendering
      })
  }, [viewingRevision, snapshotHtml.key])

  const { executeAsync: executeCommit, isPending: isCommitting } = useAction(
    commitPasteRevisionAction,
    {
      onSuccess({ data }) {
        if (!data) return
        toaster.create({
          title: t('feedback.commit_success.title', { version: data.version }),
          description: t('feedback.commit_success.description', {
            hash: data.shortHash
          }),
          type: 'success'
        })
        setViewingVersion(null)
        setSelectedRevIdx(0)
        setActiveTab('revisions')
        router.refresh()
      },
      onError({ error }) {
        toaster.create({
          title: t('feedback.commit_fail.title'),
          description: error.serverError?.message ?? 'Unknown error',
          type: 'error'
        })
      }
    }
  )

  const { executeAsync: executeRevert, isPending: isReverting } = useAction(
    revertPasteRevisionAction,
    {
      onSuccess({ data, input }) {
        if (!data) return
        toaster.create({
          title: t('feedback.rollback_success.title', {
            target: input.targetVersion
          }),
          description: t('feedback.rollback_success.description', {
            version: data.version,
            hash: data.shortHash
          }),
          type: 'success'
        })
        setViewingVersion(null)
        setSelectedRevIdx(0)
        setActiveTab('revisions')
        router.refresh()
      },
      onError({ error }) {
        toaster.create({
          title: t('feedback.rollback_fail.title'),
          description: error.serverError?.message ?? 'Unknown error',
          type: 'error'
        })
      }
    }
  )

  const { executeAsync: executeUpgrade, isPending: isUpgrading } = useAction(
    upgradePasteToGistAction,
    {
      onSuccess() {
        toaster.create({
          title: t('feedback.upgrade_success.title'),
          description: t('feedback.upgrade_success.description'),
          type: 'success'
        })
        router.refresh()
      },
      onError({ error }) {
        toaster.create({
          title: t('feedback.upgrade_fail.title'),
          description: error.serverError?.message ?? 'Unknown error',
          type: 'error'
        })
      }
    }
  )

  const revisionDiffs = useMemo(() => {
    return revisions.map((rev, idx) => {
      const parent = revisions[idx + 1]
      return computeLineDiff(parent ? parent.content : '', rev.content)
    })
  }, [revisions])

  const safeSelectedIdx = Math.min(
    selectedRevIdx,
    Math.max(revisions.length - 1, 0)
  )
  const selectedRevision = revisions[safeSelectedIdx] ?? null
  const selectedDiff = revisionDiffs[safeSelectedIdx] ?? null

  const nextVersion = useMemo(() => {
    const highestRev = revisions[0]?.version ?? 0
    return Math.max(paste.currentVersion, highestRev, 1) + 1
  }, [paste.currentVersion, revisions])

  if (!showTabs) {
    return <>{children}</>
  }

  const tabs: Array<{
    id: DetailTab
    label: string
    icon: React.ReactNode
    badge?: number
  }> = [
    {
      id: 'code',
      label: t('tabs.code'),
      icon: <HiOutlineCodeBracket className="h-4 w-4" aria-hidden />
    },
    {
      id: 'revisions',
      label: t('tabs.revisions'),
      icon: <HiOutlineClock className="h-4 w-4" aria-hidden />,
      badge: revisions.length
    }
  ]

  if (isOwner) {
    tabs.push({
      id: 'edit',
      label: t('tabs.edit'),
      icon: <HiOutlinePencilSquare className="h-4 w-4" aria-hidden />
    })
  }

  const snapshotKey = viewingRevision
    ? `${viewingRevision.id}:${viewingRevision.syntax}`
    : ''

  return (
    <Box>
      {/* Chakra-native underline Tabs with MOTION_SPRING indicator */}
      <Flex
        role="tablist"
        aria-label="Snippet views"
        gap="1"
        borderBottomWidth="1px"
        borderColor="border"
        mb="5"
        overflowX="auto"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`detail-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={classNames(
                'relative inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium whitespace-nowrap transition-colors',
                active
                  ? 'text-teal-600 dark:text-teal-300 font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {typeof tab.badge === 'number' && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-border bg-muted px-1.5 font-mono text-[11px] text-muted-foreground">
                  {tab.badge}
                </span>
              )}
              {active && (
                <m.span
                  layoutId="detail-tab-underline"
                  aria-hidden="true"
                  transition={MOTION_SPRING}
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: '2px',
                    backgroundColor: 'var(--chakra-colors-teal-solid)'
                  }}
                />
              )}
            </button>
          )
        })}
      </Flex>

      {/* PANEL 1: CODE */}
      {activeTab === 'code' && (
        <m.div
          key="panel-code"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={MOTION_ENTER}
        >
          {viewingRevision ? (
            <Box>
              <Flex
                mb="4"
                px="4"
                py="3"
                rounded="xl"
                borderWidth="1px"
                borderColor="teal.muted"
                bg="teal.subtle"
                align="center"
                justify="space-between"
                wrap="wrap"
                gap="3"
                data-testid="snapshot-banner"
              >
                <Text fontSize="sm" color="teal.fg" fontWeight="medium">
                  {t('snapshot.viewing', {
                    version: viewingRevision.version,
                    hash: viewingRevision.shortHash,
                    latest: paste.currentVersion
                  })}
                </Text>
                <Flex align="center" gap="2">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    rounded="lg"
                    onClick={() => setViewingVersion(null)}
                  >
                    {t('snapshot.back_to_latest')}
                  </Button>
                  {isOwner &&
                    viewingRevision.version !== paste.currentVersion && (
                      <Button
                        type="button"
                        size="xs"
                        colorPalette="teal"
                        variant="solid"
                        rounded="lg"
                        loading={isReverting}
                        onClick={() =>
                          void executeRevert({
                            pasteId: paste.id,
                            targetVersion: viewingRevision.version
                          })
                        }
                      >
                        <HiOutlineArrowUturnLeft
                          className="h-3.5 w-3.5"
                          aria-hidden
                        />
                        {t('snapshot.rollback')}
                      </Button>
                    )}
                </Flex>
              </Flex>

              <CodePreview
                content={viewingRevision.content}
                language={viewingRevision.syntax || 'text'}
              >
                {snapshotHtml.key === snapshotKey ? (
                  <div
                    dangerouslySetInnerHTML={{ __html: snapshotHtml.html }}
                  />
                ) : (
                  <pre className="m-0 font-code text-sm whitespace-pre">
                    <code>{viewingRevision.content}</code>
                  </pre>
                )}
              </CodePreview>
            </Box>
          ) : (
            children
          )}
        </m.div>
      )}

      {/* PANEL 2: REVISIONS & UNIFIED DIFF */}
      {activeTab === 'revisions' && (
        <m.div
          key="panel-revisions"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={MOTION_ENTER}
        >
          {revisions.length === 0 ? (
            <Card.Root
              variant="outline"
              bg="bg.panel"
              borderColor="border"
              rounded="xl"
              p="8"
              textAlign="center"
            >
              <Text fontSize="md" fontWeight="semibold" color="fg" mb="1.5">
                {t('revisions.empty_title')}
              </Text>
              <Text fontSize="sm" color="fg.muted" mb="5">
                {t('revisions.empty_desc')}
              </Text>
              {isOwner && (
                <Flex justify="center">
                  <Button
                    type="button"
                    colorPalette="teal"
                    variant="solid"
                    rounded="lg"
                    loading={isUpgrading}
                    onClick={() => void executeUpgrade({ pasteId: paste.id })}
                  >
                    <HiOutlineSparkles className="h-4 w-4" aria-hidden />
                    {t('actions.upgrade_to_gist')}
                  </Button>
                </Flex>
              )}
            </Card.Root>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[290px_minmax(0,1fr)]">
              {/* Timeline list */}
              <div
                className="flex flex-col gap-2"
                role="listbox"
                aria-label={t('tabs.revisions')}
              >
                {revisions.map((rev, idx) => {
                  const diff = revisionDiffs[idx]
                  const selected = idx === safeSelectedIdx
                  const isLatest = idx === 0
                  return (
                    <button
                      key={rev.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      data-testid={`revision-item-v${rev.version}`}
                      onClick={() => setSelectedRevIdx(idx)}
                      className={classNames(
                        'w-full rounded-xl border p-3 text-left transition-colors',
                        selected
                          ? 'border-teal-500/50 bg-teal-500/10'
                          : 'border-border bg-card hover:border-border/80 hover:bg-muted/50'
                      )}
                    >
                      <Flex
                        align="center"
                        justify="space-between"
                        gap="2"
                        mb="1.5"
                      >
                        <Flex align="center" gap="1.5">
                          <Tag
                            size="sm"
                            colorPalette={isLatest ? 'teal' : 'gray'}
                            fontFamily="mono"
                          >
                            v{rev.version}
                            {isLatest ? ` · ${t('revisions.latest_tag')}` : ''}
                          </Tag>
                          <Text
                            as="span"
                            fontSize="xs"
                            fontFamily="mono"
                            color="fg.subtle"
                          >
                            {rev.shortHash}
                          </Text>
                        </Flex>
                        <Flex
                          align="center"
                          gap="1.5"
                          fontSize="xs"
                          fontFamily="mono"
                        >
                          <span className="text-emerald-600 dark:text-emerald-400">
                            +{diff.added}
                          </span>
                          <span className="text-red-600 dark:text-red-400">
                            -{diff.removed}
                          </span>
                        </Flex>
                      </Flex>

                      <Text
                        fontSize="xs"
                        fontWeight="medium"
                        color="fg"
                        lineClamp={2}
                        mb="1"
                      >
                        {rev.message || `v${rev.version}`}
                      </Text>

                      <Flex
                        align="center"
                        justify="space-between"
                        fontSize="xs"
                        color="fg.subtle"
                      >
                        <span>{getDisplayNameByLanguageID(rev.syntax)}</span>
                        <span>
                          {formatRelativeTime(rev.createdAt, { locale })}
                        </span>
                      </Flex>
                    </button>
                  )
                })}
              </div>

              {/* Unified Diff Panel */}
              {selectedRevision && selectedDiff && (
                <Card.Root
                  variant="outline"
                  bg="bg.panel"
                  borderColor="border"
                  rounded="xl"
                  overflow="hidden"
                  data-testid="unified-diff-panel"
                >
                  <Flex
                    align="center"
                    justify="space-between"
                    wrap="wrap"
                    gap="3"
                    px="4"
                    py="3"
                    bg="bg.subtle"
                    borderBottomWidth="1px"
                    borderColor="border"
                  >
                    <Flex align="center" wrap="wrap" gap="2">
                      <Tag colorPalette="teal" size="sm" fontFamily="mono">
                        v{selectedRevision.version}
                      </Tag>
                      <Text
                        as="span"
                        fontSize="xs"
                        fontFamily="mono"
                        color="fg.muted"
                      >
                        {selectedRevision.shortHash}
                      </Text>
                      <Text fontSize="xs" fontWeight="semibold" color="fg">
                        {selectedRevision.message ||
                          `v${selectedRevision.version}`}
                      </Text>
                      <Flex
                        align="center"
                        gap="1.5"
                        fontSize="xs"
                        fontFamily="mono"
                      >
                        <span className="text-emerald-600 dark:text-emerald-400">
                          +{selectedDiff.added}
                        </span>
                        <span className="text-red-600 dark:text-red-400">
                          -{selectedDiff.removed}
                        </span>
                      </Flex>
                    </Flex>

                    <Flex align="center" gap="2">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        rounded="lg"
                        onClick={() => {
                          setViewingVersion(
                            safeSelectedIdx === 0
                              ? null
                              : selectedRevision.version
                          )
                          setActiveTab('code')
                        }}
                      >
                        <HiOutlineEye className="h-3.5 w-3.5" aria-hidden />
                        {t('revisions.view_snapshot')}
                      </Button>

                      {isOwner && (
                        <Button
                          type="button"
                          size="xs"
                          colorPalette="teal"
                          variant="outline"
                          rounded="lg"
                          disabled={safeSelectedIdx === 0 || isReverting}
                          loading={isReverting}
                          loadingText={t('revisions.rolling_back')}
                          data-testid="rollback-revision-button"
                          onClick={() =>
                            void executeRevert({
                              pasteId: paste.id,
                              targetVersion: selectedRevision.version
                            })
                          }
                        >
                          <HiOutlineArrowUturnLeft
                            className="h-3.5 w-3.5"
                            aria-hidden
                          />
                          {t('revisions.rollback')}
                        </Button>
                      )}
                    </Flex>
                  </Flex>

                  <Box overflowX="auto" maxH="540px" overflowY="auto">
                    {selectedDiff.rows.length === 0 ? (
                      <Flex
                        align="center"
                        justify="center"
                        py="10"
                        color="fg.subtle"
                        fontSize="sm"
                      >
                        {t('revisions.no_diff')}
                      </Flex>
                    ) : (
                      <table
                        className="w-full border-collapse font-code text-xs leading-6"
                        aria-label="Unified Diff"
                      >
                        <tbody>
                          {selectedDiff.rows.map((row, rIdx) => {
                            const rowClass =
                              row.type === 'add'
                                ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                                : row.type === 'del'
                                  ? 'bg-red-500/12 text-red-800 dark:text-red-200'
                                  : 'text-foreground'
                            const sign =
                              row.type === 'add'
                                ? '+'
                                : row.type === 'del'
                                  ? '-'
                                  : ' '
                            return (
                              <tr key={rIdx} className={rowClass}>
                                <td className="w-10 select-none border-r border-border/60 px-2 text-right text-muted-foreground tabular-nums">
                                  {row.oldLine ?? ''}
                                </td>
                                <td className="w-10 select-none border-r border-border/60 px-2 text-right text-muted-foreground tabular-nums">
                                  {row.newLine ?? ''}
                                </td>
                                <td className="w-6 select-none text-center font-semibold">
                                  {sign}
                                </td>
                                <td className="px-2 whitespace-pre">
                                  {row.text}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    )}
                  </Box>
                </Card.Root>
              )}
            </div>
          )}
        </m.div>
      )}

      {/* PANEL 3: EDIT & COMMIT (Owner Only) */}
      {activeTab === 'edit' && isOwner && (
        <EditCommitPanel
          key={`${paste.id}:${paste.currentVersion}`}
          paste={paste}
          nextVersion={nextVersion}
          syntaxOptions={syntaxOptions}
          isCommitting={isCommitting}
          onCommit={(payload) => void executeCommit(payload)}
        />
      )}
    </Box>
  )
}

function EditCommitPanel({
  paste,
  nextVersion,
  syntaxOptions,
  isCommitting,
  onCommit
}: {
  paste: CachedRenderedPaste
  nextVersion: number
  syntaxOptions: SelectOption[]
  isCommitting: boolean
  onCommit: (payload: {
    pasteId: string
    title: string
    description: string
    syntax: string
    content: string
    commitMessage: string
  }) => void
}) {
  const t = useTranslations('code-preview')
  const [editTitle, setEditTitle] = useState(paste.title)
  const [editDescription, setEditDescription] = useState(
    paste.description ?? ''
  )
  const [editSyntax, setEditSyntax] = useState(paste.syntax || 'text')
  const [editContent, setEditContent] = useState(paste.rawContent)
  const [editCommitMsg, setEditCommitMsg] = useState('')

  const editDiffPreview = useMemo(
    () => computeLineDiff(paste.rawContent, editContent),
    [paste.rawContent, editContent]
  )

  return (
    <m.div
      key="panel-edit"
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={MOTION_ENTER}
    >
      <Card.Root
        variant="outline"
        bg="bg.panel"
        borderColor="border"
        rounded="xl"
        overflow="hidden"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!editContent.trim()) return
            onCommit({
              pasteId: paste.id,
              title: editTitle,
              description: editDescription,
              syntax: editSyntax,
              content: editContent,
              commitMessage: editCommitMsg
            })
          }}
        >
          <Box p={{ base: 4, sm: 6 }}>
            <SimpleGrid columns={{ base: 1, md: 2 }} gap="4" mb="4">
              <Field w="100%" label={t('edit.title_label')}>
                <Input
                  type="text"
                  maxLength={MAX_TITLE_LENGTH}
                  h="10"
                  bg="bg.canvas"
                  borderColor="border"
                  rounded="lg"
                  placeholder={t('edit.title_placeholder')}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </Field>

              <Field w="100%" label={t('edit.description_label')}>
                <Input
                  type="text"
                  maxLength={MAX_DESCRIPTION_LENGTH}
                  h="10"
                  bg="bg.canvas"
                  borderColor="border"
                  rounded="lg"
                  placeholder={t('edit.description_placeholder')}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                />
              </Field>
            </SimpleGrid>

            <Box maxW={{ base: 'full', md: '320px' }} mb="4">
              <Field w="100%" label={t('edit.syntax_label')}>
                <Select<SelectOption, false>
                  instanceId="detail-edit-syntax"
                  chakraStyles={selectStyles}
                  options={syntaxOptions}
                  value={
                    syntaxOptions.find((o) => o.value === editSyntax) ?? null
                  }
                  onChange={(opt) => setEditSyntax(opt ? opt.value : 'text')}
                />
              </Field>
            </Box>

            <Box>
              <Flex align="center" justify="space-between" mb="2" gap="2">
                <Text fontSize="sm" fontWeight="medium" color="fg">
                  {t('edit.content_label')}
                </Text>
                <Text fontSize="xs" fontFamily="mono" color="fg.muted">
                  {editDiffPreview.added === 0 &&
                  editDiffPreview.removed === 0 ? (
                    t('edit.unchanged')
                  ) : (
                    <>
                      <span className="text-emerald-600 dark:text-emerald-400">
                        +{editDiffPreview.added}
                      </span>{' '}
                      <span className="text-red-600 dark:text-red-400">
                        -{editDiffPreview.removed}
                      </span>
                    </>
                  )}
                </Text>
              </Flex>
              <Textarea
                className="font-code text-sm leading-relaxed"
                bg="bg.canvas"
                borderColor="border"
                rounded="lg"
                p="4"
                minH="320px"
                maxLength={MAX_CONTENT_LENGTH}
                spellCheck={false}
                resize="vertical"
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
              />
            </Box>
          </Box>

          <Flex
            align="flex-end"
            justify="space-between"
            wrap="wrap"
            gap="3"
            px={{ base: 4, sm: 6 }}
            py="4"
            bg="bg.subtle"
            borderTopWidth="1px"
            borderColor="border"
          >
            <Box flex="1" minW="240px">
              <Field w="100%" label={t('edit.commit_message_label')}>
                <Input
                  type="text"
                  maxLength={MAX_COMMIT_MESSAGE_LENGTH}
                  h="9"
                  bg="bg.canvas"
                  borderColor="border"
                  rounded="lg"
                  placeholder={t('edit.commit_message_placeholder')}
                  value={editCommitMsg}
                  onChange={(e) => setEditCommitMsg(e.target.value)}
                />
              </Field>
            </Box>

            <Button
              type="submit"
              colorPalette="teal"
              variant="solid"
              rounded="lg"
              px="5"
              loading={isCommitting}
              disabled={isCommitting || !editContent.trim()}
              loadingText={t('edit.submitting')}
              data-testid="commit-revision-button"
            >
              {t('edit.submit', { version: nextVersion })}
            </Button>
          </Flex>
        </form>
      </Card.Root>
    </m.div>
  )
}
