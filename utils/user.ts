import { env } from '@/env.mjs'
import { type User } from '@/generated/prisma/client'
import md5 from 'md5'
import { type Session } from 'next-auth'

export function getUserAvatar(
  session: Session | Partial<Pick<User, 'email' | 'avatar'>> | undefined | null
) {
  const user: Partial<Pick<Session['user'], 'email' | 'avatar'>> | undefined =
    (session as Session)?.user ||
    (session as Partial<Pick<User, 'email' | 'avatar'>>) ||
    undefined
  // console.log(user)
  return (
    user?.avatar ??
    env.NEXT_PUBLIC_AUTH_GRAVATAR_MIRROR.replace(
      '{hash}',
      user?.email ? md5(user.email) : ''
    )
  )
}
