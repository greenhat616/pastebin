import {
  assertCanDeletePasskey,
  betterAuthInstance,
  type BetterAuthSession
} from '@/libs/auth/better-auth'
import { headers } from 'next/headers'
import 'server-only'

export const auth = betterAuthInstance
export { assertCanDeletePasskey }
export type AuthSession = BetterAuthSession

export async function getServerSession(): Promise<AuthSession | null> {
  return auth.api.getSession({
    headers: await headers(),
    query: { disableCookieCache: true }
  })
}
