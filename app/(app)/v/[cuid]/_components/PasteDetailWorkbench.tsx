'use client'
import {
  useContentCaptcha,
  useRevisionCommand
} from '@/components/captcha/content'

import {
  commitPasteRevisionAction,
  getRevisionDiffTokensAction,
  revertPasteRevisionAction,
  upgradePasteToGistAction
} from '@/actions/paste'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Tag } from '@/components/ui/tag'
import { toaster } from '@/components/ui/toaster'
import { PasteType } from '@/enums/paste'
import type { CachedRenderedPaste, PasteRevisionDTO } from '@/libs/dal/paste'
import { GistFilesEditor } from '@/components/gist-files'
import { FileDiffPanel } from './FileDiffPanel'
import { computeMultiFileDiff, type RevisionDiffTokensMap } from '@/libs/diff'
import { MOTION_ENTER, MOTION_SPRING } from '@/libs/motion'
import { useRouter } from '@/libs/navigation'
import {
  getDisplayNameByLanguageID,
  defaultFilename,
  detectSyntax
} from '@/libs/shiki/languages'
import {
  MAX_COMMIT_MESSAGE_LENGTH,
  GistFilesSchema,
  type CommitPasteRevisionInput,
  MAX_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH
} from '@/libs/validation/paste'
import { formatRelativeTime } from '@/utils/formatter'
import { classNames } from '@/utils/helper'
import { Box, Card, Flex, Input, SimpleGrid, Text } from '@chakra-ui/react'
import { m } from 'motion/react'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useAction } from 'next-safe-action/hooks'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  HiOutlineArrowUturnLeft,
  HiOutlineClock,
  HiOutlineCodeBracket,
  HiOutlineEye,
  HiOutlinePencilSquare,
  HiOutlineShare,
  HiOutlineSparkles
} from 'react-icons/hi2'
import { useLineReview } from '@/components/comments/LineReview'
import CodePreview from './CodePreview'

type DetailTab = 'code' | 'revisions' | 'edit'

type Props = {
  paste: CachedRenderedPaste
  revisions: PasteRevisionDTO[]
  isOwner: boolean
  locale: string
  children: React.ReactNode
}

export function DetailHeaderActions() {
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
  const router = useRouter()
  const command = useRevisionCommand()

  const isGistOrVersioned =
    paste.type === PasteType.Gist ||
    paste.currentVersion > 1 ||
    revisions.length > 0
  const showTabs = isGistOrVersioned || isOwner

  const params = useSearchParams()
  const [activeTab, setActiveTab] = useState<DetailTab>(
    isOwner && params?.get('tab') === 'edit' ? 'edit' : 'code'
  )
  const [selectedRevIdx, setSelectedRevIdx] = useState(0)
  const [viewingVersion, setViewingVersion] = useState<number | null>(null)
  const jump = useLineReview()?.target
  useEffect(() => {
    if (!jump) return
    const frame = requestAnimationFrame(() => {
      setActiveTab('code')
      setViewingVersion(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [jump])
  const viewingRevision = useMemo(
    () =>
      viewingVersion === null
        ? null
        : (revisions.find((r) => r.version === viewingVersion) ?? null),
    [revisions, viewingVersion]
  )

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

  const safeSelectedIdx = Math.min(
    selectedRevIdx,
    Math.max(revisions.length - 1, 0)
  )
  const selectedRevision = revisions[safeSelectedIdx] ?? null
  const selectedDiff = useMemo(
    () =>
      activeTab === 'revisions' && selectedRevision
        ? computeMultiFileDiff(
            revisions[safeSelectedIdx + 1]?.files ?? [],
            selectedRevision.files
          )
        : null,
    [activeTab, revisions, safeSelectedIdx, selectedRevision]
  )

  const diffTokensCacheRef = useRef<Map<string, RevisionDiffTokensMap>>(
    new Map()
  )
  const [diffTokensByKey, setDiffTokensByKey] = useState<
    Record<string, RevisionDiffTokensMap>
  >({})
  const [highlightingKey, setHighlightingKey] = useState<string | null>(null)

  const selectedRevCacheKey = selectedRevision
    ? `${paste.id}:${selectedRevision.id}`
    : null

  const hasDiffRows = Boolean(
    selectedDiff?.entries.some(
      (entry) => entry.status !== 'unchanged' && entry.diff.rows.length > 0
    )
  )

  useEffect(() => {
    if (
      activeTab !== 'revisions' ||
      !selectedRevision ||
      !selectedRevCacheKey ||
      !hasDiffRows
    ) {
      return
    }
    if (diffTokensCacheRef.current.has(selectedRevCacheKey)) {
      return
    }

    let cancelled = false
    const frameId = requestAnimationFrame(() => {
      if (!cancelled) setHighlightingKey(selectedRevCacheKey)
    })

    Promise.resolve(
      getRevisionDiffTokensAction({
        pasteId: paste.id,
        version: selectedRevision.version
      })
    )
      .then((res) => {
        if (cancelled) return
        if (res?.data?.files) {
          diffTokensCacheRef.current.set(selectedRevCacheKey, res.data.files)
          setDiffTokensByKey((prev) => ({
            ...prev,
            [selectedRevCacheKey]: res.data!.files
          }))
        }
      })
      .catch(() => {
        // Plain-text diff remains visible as fallback.
      })
      .finally(() => {
        if (!cancelled) {
          setHighlightingKey((prev) =>
            prev === selectedRevCacheKey ? null : prev
          )
        }
      })

    return () => {
      cancelled = true
      cancelAnimationFrame(frameId)
    }
  }, [activeTab, hasDiffRows, paste.id, selectedRevCacheKey, selectedRevision])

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

  return (
    <Box>
      {command.dialog}
      {/* Chakra-native underline Tabs with MOTION_SPRING indicator */}
      <Flex
        role="tablist"
        aria-label="Snippet views"
        gap="1"
        borderBottomWidth="1px"
        borderColor="border"
        mb="5"
        pt="1"
        px="1"
        mx="-1"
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
                'relative inline-flex items-center gap-2 rounded-t-md px-3.5 py-2.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-500',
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
                        loading={isReverting || command.busy}
                        onClick={() =>
                          void command.run(
                            {
                              kind: 'revert',
                              pasteId: paste.id,
                              targetVersion: viewingRevision.version
                            },
                            (captcha) =>
                              executeRevert({
                                pasteId: paste.id,
                                targetVersion: viewingRevision.version,
                                captcha
                              })
                          )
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
                key={viewingRevision.id}
                files={viewingRevision.files}
              />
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
                    loading={isUpgrading || command.busy}
                    onClick={() =>
                      void command.run(
                        { kind: 'upgrade', pasteId: paste.id },
                        (captcha) =>
                          executeUpgrade({ pasteId: paste.id, captcha })
                      )
                    }
                  >
                    <HiOutlineSparkles className="h-4 w-4" aria-hidden />
                    {t('actions.upgrade_to_gist')}
                  </Button>
                </Flex>
              )}
            </Card.Root>
          ) : (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[272px_minmax(0,1fr)]">
              {/* Timeline list */}
              <div
                className="flex flex-col gap-2"
                role="listbox"
                aria-label={t('tabs.revisions')}
              >
                {revisions.map((rev, idx) => {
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
                        'w-full rounded-xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-500',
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
                        <Text fontSize="xs" color="fg.muted">
                          {t('file_count', { count: rev.files.length })}
                        </Text>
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
                  minW="0"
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
                          +{selectedDiff.totalAdded}
                        </span>
                        <span className="text-red-600 dark:text-red-400">
                          -{selectedDiff.totalRemoved}
                        </span>
                      </Flex>
                    </Flex>

                    <Flex align="center" wrap="wrap" gap="2">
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
                          loading={isReverting || command.busy}
                          loadingText={t('revisions.rolling_back')}
                          data-testid="rollback-revision-button"
                          onClick={() =>
                            void command.run(
                              {
                                kind: 'revert',
                                pasteId: paste.id,
                                targetVersion: selectedRevision.version
                              },
                              (captcha) =>
                                executeRevert({
                                  pasteId: paste.id,
                                  targetVersion: selectedRevision.version,
                                  captcha
                                })
                            )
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

                  <FileDiffPanel
                    key={selectedRevision.id}
                    entries={selectedDiff.entries}
                    syntaxTokens={
                      selectedRevCacheKey
                        ? diffTokensByKey[selectedRevCacheKey]
                        : undefined
                    }
                    isHighlighting={
                      Boolean(selectedRevCacheKey) &&
                      highlightingKey === selectedRevCacheKey
                    }
                  />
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
          isCommitting={isCommitting}
          onCommit={executeCommit}
        />
      )}
    </Box>
  )
}

function EditCommitPanel({
  paste,
  nextVersion,
  isCommitting,
  onCommit
}: {
  paste: CachedRenderedPaste
  nextVersion: number
  isCommitting: boolean
  onCommit: (payload: CommitPasteRevisionInput) => Promise<unknown>
}) {
  const t = useTranslations('code-preview')
  const captcha = useContentCaptcha({ kind: 'commit', pasteId: paste.id })
  const [editTitle, setEditTitle] = useState(paste.title)
  const [editDescription, setEditDescription] = useState(
    paste.description ?? ''
  )
  const [files, setFiles] = useState(() =>
    paste.files.map(({ id, syntax, content, filename }, i) => ({
      id: id ?? 'legacy-' + i,
      filename: filename || defaultFilename(syntax, i + 1),
      syntax,
      content,
      syntaxManual:
        syntax !== detectSyntax(filename || defaultFilename(syntax, i + 1))
    }))
  )
  const [editCommitMsg, setEditCommitMsg] = useState('')
  const valid = GistFilesSchema.safeParse(files).success
  const deferredFiles = React.useDeferredValue(files)
  const editDiffPreview = useMemo(
    () => computeMultiFileDiff(paste.files, deferredFiles),
    [paste.files, deferredFiles]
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
            if (!valid || !captcha.ready) return
            void onCommit({
              captcha: captcha.proof,
              pasteId: paste.id,
              title: editTitle,
              description: editDescription,
              files,
              commitMessage: editCommitMsg
            }).finally(captcha.refresh)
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

            <GistFilesEditor files={files} onChange={setFiles} />
            <Text fontSize="xs" color="fg.muted" mt="3">
              {t('edit.changed', {
                count: editDiffPreview.entries.filter(
                  (entry) => entry.status !== 'unchanged'
                ).length
              })}{' '}
              · +{editDiffPreview.totalAdded} −{editDiffPreview.totalRemoved}
            </Text>
          </Box>

          {captcha.widget}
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
              disabled={!captcha.ready || isCommitting || !valid}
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
