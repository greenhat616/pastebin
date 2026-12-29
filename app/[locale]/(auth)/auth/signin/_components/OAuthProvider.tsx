'use client'

import { Button } from '@/components/ui/button'
import { toaster } from '@/components/ui/toaster'
import { authClient } from '@/libs/auth/client'
import type { SupportedOAuthProvider } from '@/libs/validation/user'
import { sanitizeCallbackUrl } from '@/utils/url'
import { AbsoluteCenter, Box, Stack } from '@chakra-ui/react'
import { useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import React, { useState } from 'react'

type OAuthProviderProps = {
  providers: Array<{
    id: SupportedOAuthProvider
    name: string
    icon: React.ReactElement
  }>
}

export default function OAuthProvider(props: OAuthProviderProps) {
  const t = useTranslations()
  const searchParams = useSearchParams()
  const [loadingProvider, setLoadingProvider] =
    useState<SupportedOAuthProvider | null>(null)

  const handleSocialSignIn = async (providerId: SupportedOAuthProvider) => {
    setLoadingProvider(providerId)
    try {
      const callbackURL = sanitizeCallbackUrl(
        searchParams.get('callbackUrl'),
        window.location.origin
      )
      const res = await authClient.signIn.social({
        provider: providerId,
        callbackURL
      })
      if (res?.error) {
        toaster.error({
          title: t('auth.signin.credentials.feedback.error.title'),
          description: res.error.message ?? 'OAuth sign-in failed',
          duration: 5000
        })
      }
    } finally {
      setLoadingProvider(null)
    }
  }

  if (props.providers.length === 0) {
    return null
  }

  return (
    <>
      {/* Social Login */}
      <Box position="relative" paddingY="4">
        <AbsoluteCenter className="bg-card text-muted-foreground px-4">
          {t('auth.signin.divider')}
        </AbsoluteCenter>
      </Box>
      <Stack gap={4}>
        {props.providers.map((provider) => {
          return (
            <Button
              key={provider.id}
              colorScheme="gray"
              size="lg"
              rounded="xl"
              loading={loadingProvider === provider.id}
              disabled={loadingProvider !== null}
              onClick={() => void handleSocialSignIn(provider.id)}
            >
              {provider.icon}
              {t('auth.signin.sso', {
                provider: provider.name
              })}
            </Button>
          )
        })}
      </Stack>
    </>
  )
}
