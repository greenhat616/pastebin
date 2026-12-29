'use client'
import { useAuthCaptcha } from '@/components/captcha/useAuthCaptcha'
import { proofHeaders } from '@/libs/captcha/proof'
import { Button, Flex, Stack, Text } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useState, useTransition } from 'react'
import { authClient } from '@/libs/auth/client'

export function EmailVerification({
  email,
  verified,
  available
}: {
  email: string
  verified: boolean
  available: boolean
}) {
  const t = useTranslations('dashboard.settings')
  const captcha = useAuthCaptcha(
    !verified && available ? 'verify_resend' : null
  )
  const [busy, start] = useTransition()
  const [message, setMessage] = useState('')
  const [sent, setSent] = useState(false)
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
    <Stack borderWidth="1px" rounded="xl" bg="bg.panel" p="6">
      <Flex gap="3" align="center" wrap="wrap" justify="space-between">
        <Text overflowWrap="anywhere">
          {email} · {verified ? t('verified') : t('unverified')}
        </Text>
        {!verified && available && (
          <Button
            size="sm"
            variant="outline"
            loading={busy}
            disabled={!captcha.ready}
            onClick={send}
          >
            {sent ? t('resendVerification') : t('sendVerification')}
          </Button>
        )}
      </Flex>
      {captcha.widget}
      <Text role="status" fontSize="sm" color="fg.muted">
        {!verified && !available ? t('verifyFailed') : message}
      </Text>
    </Stack>
  )
}
