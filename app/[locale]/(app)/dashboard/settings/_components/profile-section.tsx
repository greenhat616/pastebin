import { providers } from '@/libs/auth/providers'
import { getCurrentSession } from '@/libs/dal/auth'
import {
  getSafeUserProfileDTO,
  getUserLinkedAccountProviders
} from '@/libs/dal/user'
import Profiles from './profiles'

export default async function ProfileSection() {
  const session = await getCurrentSession()
  if (!session) return null
  const [user, linkedProviders] = await Promise.all([
    getSafeUserProfileDTO(session.user.id),
    getUserLinkedAccountProviders(session.user.id)
  ])
  if (!user) return null
  const ssos = providers.map((provider) => ({
    ...provider,
    connected: linkedProviders.includes(provider.id)
  }))
  return <Profiles user={user} ssos={ssos} />
}
