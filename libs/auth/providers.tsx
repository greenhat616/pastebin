import type { SupportedOAuthProvider } from '@/libs/validation/user'
import type { ReactElement } from 'react'
import { FaGithub, FaGoogle } from 'react-icons/fa6'

export type OAuthProviderMeta = {
  id: SupportedOAuthProvider
  name: string
  icon: ReactElement
}

export const providers: OAuthProviderMeta[] = [
  {
    id: 'github',
    name: 'GitHub',
    icon: <FaGithub />
  },
  {
    id: 'google',
    name: 'Google',
    icon: <FaGoogle />
  }
]
