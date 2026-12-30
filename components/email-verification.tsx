'use client'
import { useAuthCaptcha } from '@/components/captcha/useAuthCaptcha'
import { proofHeaders } from '@/libs/captcha/proof'
import { Button, Box, Text } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useState, useTransition, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { authClient } from '@/libs/auth/client'

export function EmailVerification({
  email,
  label
}: {
  email: string
  label: string
}) {
  const t = useTranslations('dashboard.settings')
  const router = useRouter()
  const captcha = useAuthCaptcha('verify_resend')
  const [busy, start] = useTransition()
  const [message, setMessage] = useState('')
  const [sent, setSent] = useState(false)
  useEffect(() => {
    if (!sent) return
    const update = () => router.refresh()
    window.addEventListener('focus', update)
    return () => window.removeEventListener('focus', update)
  }, [sent, router])

  function send() {
    start(async () => {
      try {
        const result = await authClient.sendVerificationEmail(
          { email },
          { headers: proofHeaders(captcha.proof) }
        )
        if (result.error) {
          setMessage(
            result.error.code === 'VERIFICATION_LIMITED'
              ? t('verifyLimited')
              : t('verifyFailed')
          )
          return
        }
        setSent(true)
        setMessage(t('verifySent'))
      } catch {
        setMessage(t('verifyFailed'))
      } finally {
        captcha.refresh()
      }
    })
  }
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        loading={busy}
        disabled={busy || !captcha.ready}
        onClick={send}
      >
        {sent ? t('resendVerification') : label}
      </Button>
      {(captcha.required || !captcha.ready) && (
        <Box w="full" overflowX="auto">
          {captcha.widget}
        </Box>
      )}
      {message && (
        <Text w="full" role="status" fontSize="sm" color="fg.muted">
          {message}
        </Text>
      )}
    </>
  )
}
