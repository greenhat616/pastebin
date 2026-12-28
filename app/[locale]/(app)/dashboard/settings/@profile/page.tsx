import { auth } from '@/libs/auth'
import { providers } from '@/libs/auth/providers'
import client from '@/libs/prisma/client'
import Profiles, { type SafeUserProfile } from '../_components/profiles'

async function getSSOs(userID: string) {
  const accounts = await client.account.findMany({
    where: {
      userId: userID
    }
  })
  return providers.map((provider) => {
    return {
      ...provider,
      connected: accounts.some((account) => account.provider === provider.id)
    }
  })
}

export default async function ProfilePage() {
  const session = await auth()
  if (!session) return null
  const user: SafeUserProfile | null = await client.user.findUnique({
    where: {
      id: session.user.id
    },
    select: {
      id: true,
      email: true,
      name: true,
      avatar: true,
      website: true,
      bio: true
    }
  })
  if (!user) return null
  const ssos = await getSSOs(session.user.id)
  return <Profiles user={user} ssos={ssos} />
}
