'use client'
import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { contentChallengeAction } from '@/actions/content-captcha'
import type { ContentTarget } from '@/libs/captcha/targets'
import type { Challenge, Proof } from '@/libs/captcha/types'
import {
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogRoot,
  DialogTitle,
  DialogCloseTrigger
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { toaster } from '@/components/ui/toaster'
import { CaptchaWidget } from './CaptchaWidget'
import { useCaptchaAttempt } from './useCaptchaAttempt'

export function useContentCaptcha(target: ContentTarget) {
  return useCaptchaAttempt(JSON.stringify(target), () =>
    contentChallengeAction(target)
  )
}

type Command = (proof?: Proof) => Promise<{ data?: unknown } | undefined>
type Pending = { target: ContentTarget; submit: Command }
// Only request an upgrade or rollback challenge after a click. A dashboard
// can contain many rows, each with a different target.
export function useRevisionCommand() {
  const t = useTranslations('errors')
  const pending = useRef<Pending | null>(null)
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  const [proof, setProof] = useState<Proof>()
  const [loading, setLoading] = useState(false)
  function clear() {
    pending.current = null
    setChallenge(null)
    setProof(undefined)
    setLoading(false)
  }
  function failed(message?: string) {
    clear()
    toaster.error({ title: message ?? t('captcha_required') })
  }
  async function request(command: Pending, retry = false) {
    try {
      const result = await contentChallengeAction(command.target)
      if (pending.current !== command) return
      if (!result.data) return failed(result.serverError?.message)
      if (!result.data.required) {
        if (!retry) await command.submit()
        return clear()
      }
      setChallenge(result.data)
      setLoading(false)
    } catch {
      failed()
    }
  }
  function run(target: ContentTarget, submit: Command) {
    if (pending.current) return
    pending.current = { target, submit }
    setLoading(true)
    return request(pending.current)
  }
  async function confirm() {
    const command = pending.current
    if (!command || !proof || loading) return
    setLoading(true)
    setProof(undefined)
    try {
      const result = await command.submit(proof)
      if (result?.data) return clear()
    } catch {
      toaster.error({ title: t('operation_failed') })
    }
    // A failed write spent the proof. Never resubmit the command automatically.
    await request(command, true)
  }
  const dialog = challenge && (
    <DialogRoot
      open
      trapFocus={false}
      modal={false}
      closeOnInteractOutside={false}
      closeOnEscape={!loading}
      onOpenChange={(event) => {
        if (!event.open && !loading) clear()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('captcha_required')}</DialogTitle>
        </DialogHeader>
        {!loading && <DialogCloseTrigger />}
        <DialogBody>
          {!loading && (
            <CaptchaWidget
              challenge={challenge}
              onProof={setProof}
              onInvalid={() => failed()}
            />
          )}
          <Button
            mt="3"
            colorPalette="teal"
            disabled={!proof || loading}
            loading={loading}
            onClick={confirm}
          >
            {t('captcha_confirm')}
          </Button>
        </DialogBody>
      </DialogContent>
    </DialogRoot>
  )
  return { run, dialog, busy: !!challenge || loading }
}
