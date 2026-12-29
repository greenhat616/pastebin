import { env } from '@/env.mjs'
import type { SupportedOAuthProvider } from '@/libs/validation/user'
import 'server-only'

export type OAuthProviderId = SupportedOAuthProvider

export type OAuthEnv = Pick<
  typeof env,
  | 'AUTH_GITHUB_ID'
  | 'AUTH_GITHUB_SECRET'
  | 'AUTH_GOOGLE_ID'
  | 'AUTH_GOOGLE_SECRET'
>

export type SocialProviderCredentials = {
  clientId: string
  clientSecret: string
}

export type ConfiguredSocialProviders = Partial<
  Record<OAuthProviderId, SocialProviderCredentials>
>

export function getEnabledOAuthProviderMap(
  authEnv: OAuthEnv = env
): Record<OAuthProviderId, boolean> {
  return {
    github: Boolean(authEnv.AUTH_GITHUB_ID && authEnv.AUTH_GITHUB_SECRET),
    google: Boolean(authEnv.AUTH_GOOGLE_ID && authEnv.AUTH_GOOGLE_SECRET)
  }
}

export function getEnabledOAuthProviders(
  authEnv: OAuthEnv = env
): OAuthProviderId[] {
  const enabled = getEnabledOAuthProviderMap(authEnv)
  const list: OAuthProviderId[] = []
  if (enabled.github) list.push('github')
  if (enabled.google) list.push('google')
  return list
}

export function buildSocialProvidersConfig(
  authEnv: OAuthEnv = env
): ConfiguredSocialProviders {
  const socialProviders: ConfiguredSocialProviders = {}
  if (authEnv.AUTH_GITHUB_ID && authEnv.AUTH_GITHUB_SECRET) {
    socialProviders.github = {
      clientId: authEnv.AUTH_GITHUB_ID,
      clientSecret: authEnv.AUTH_GITHUB_SECRET
    }
  }
  if (authEnv.AUTH_GOOGLE_ID && authEnv.AUTH_GOOGLE_SECRET) {
    socialProviders.google = {
      clientId: authEnv.AUTH_GOOGLE_ID,
      clientSecret: authEnv.AUTH_GOOGLE_SECRET
    }
  }
  return socialProviders
}
