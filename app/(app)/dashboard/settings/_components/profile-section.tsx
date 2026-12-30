import { getEnabledOAuthProviders } from '@/libs/auth/oauth'
import { providers } from '@/libs/auth/providers'
import { getCurrentActiveUser } from '@/libs/dal/auth'
import {
  getSafeUserProfileDTO,
  getUserLinkedAccounts,
  getUserPasskeys
} from '@/libs/dal/user'
import Profiles from './profiles'
import type { ProfileFormProps } from './form'

export default async function ProfileSection({
  verification
}: Pick<ProfileFormProps, 'verification'> = {}) {
  const viewer = await getCurrentActiveUser()
  if (!viewer) return null

  // Intentionally NOT awaited so passkey listing streams on demand via
  // React 19 `use(passkeysPromise)` + `<Suspense>` without blocking Settings SSR.
  const passkeysPromise = getUserPasskeys(viewer.id)

  const [user, linkedAccounts] = await Promise.all([
    getSafeUserProfileDTO(viewer.id),
    getUserLinkedAccounts(viewer.id)
  ])
  if (!user) return null
  const enabledProviderSet = new Set(getEnabledOAuthProviders())
  const linkedByProvider = new Map(
    linkedAccounts.map((account) => [account.providerId, account.id])
  )
  const ssos = providers
    .filter(
      (provider) =>
        enabledProviderSet.has(provider.id) || linkedByProvider.has(provider.id)
    )
    .map((provider) => {
      const linkedAccountId = linkedByProvider.get(provider.id)
      return {
        ...provider,
        connected: Boolean(linkedAccountId),
        linkedAccountId
      }
    })
  return (
    <Profiles
      verification={verification}
      user={user}
      ssos={ssos}
      passkeysPromise={passkeysPromise}
    />
  )
}
