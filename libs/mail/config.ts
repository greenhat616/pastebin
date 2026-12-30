import 'server-only'
import { Role } from '@/enums/user'
import type { z } from 'zod'
import type { mailSchema } from '@/libs/settings/schema'
import { env } from '@/env.mjs'
import { parseSender } from './address'

export const aliyunRegions = {
  'cn-hangzhou': ['dm.aliyuncs.com', '2015-11-23'],
  'ap-southeast-1': ['dm.ap-southeast-1.aliyuncs.com', '2017-06-22'],
  'ap-southeast-2': ['dm.ap-southeast-2.aliyuncs.com', '2017-06-22'],
  'us-east-1': ['dm.us-east-1.aliyuncs.com', '2017-06-22'],
  'eu-central-1': ['dm.eu-central-1.aliyuncs.com', '2017-06-22']
} as const

function required(value?: string) {
  if (!value || /\s/.test(value)) throw new Error('CONFIG')
  return value
}

export function providerId() {
  return (
    env.MAIL_PROVIDER ??
    (env.RESEND_API_KEY && env.EMAIL_FROM ? 'resend' : 'none')
  )
}
export type ProviderId = ReturnType<typeof providerId>

export function mailConfig() {
  const id = providerId()
  if (env.MAIL_FORCE_OFF === 'true' || id === 'none')
    return { id: 'none' } as const
  if (id === 'log') {
    if (env.NODE_ENV === 'production') throw new Error('CONFIG')
    return { id } as const
  }
  const from = parseSender(env.EMAIL_FROM ?? '')
  if (!from) throw new Error('CONFIG')
  switch (id) {
    case 'resend':
      return { id, from, key: required(env.RESEND_API_KEY) } as const
    case 'mailgun': {
      const domain = required(env.MAILGUN_DOMAIN).toLowerCase()
      const region = env.MAILGUN_REGION ?? 'us'
      if (
        !['us', 'eu'].includes(region) ||
        domain.length > 253 ||
        !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)
      )
        throw new Error('CONFIG')
      return {
        id,
        from,
        domain,
        host: region === 'eu' ? 'api.eu.mailgun.net' : 'api.mailgun.net',
        key: required(env.MAILGUN_API_KEY)
      } as const
    }
    case 'aliyun': {
      const region = env.ALIYUN_DM_REGION ?? 'cn-hangzhou'
      if (!Object.hasOwn(aliyunRegions, region)) throw new Error('CONFIG')
      const [host, version] =
        aliyunRegions[region as keyof typeof aliyunRegions]
      return {
        id,
        from,
        region,
        host,
        version,
        keyId: required(env.ALIYUN_DM_ACCESS_KEY_ID),
        secret: required(env.ALIYUN_DM_ACCESS_KEY_SECRET),
        token:
          env.ALIYUN_DM_SECURITY_TOKEN && required(env.ALIYUN_DM_SECURITY_TOKEN)
      } as const
    }
    case 'ses': {
      const region = required(env.SES_REGION)
      if (
        !/^(us|eu|ca|ap|sa|af|me|il|mx)-(?:gov-)?[a-z]{2,12}-[1-9]$/.test(
          region
        )
      )
        throw new Error('CONFIG')
      return {
        id,
        from,
        region,
        host: 'email.' + region + '.amazonaws.com',
        keyId: required(env.SES_ACCESS_KEY_ID),
        secret: required(env.SES_SECRET_ACCESS_KEY),
        token: env.SES_SESSION_TOKEN && required(env.SES_SESSION_TOKEN)
      } as const
    }
    default:
      throw new Error('CONFIG')
  }
}

export type MailConfig = ReturnType<typeof mailConfig>
export type HttpConfig = Exclude<MailConfig, { id: 'none' | 'log' }>

export function healthCheck() {
  const provider = providerId()
  try {
    const config = mailConfig()
    return {
      provider,
      ready: config.id !== 'none' && config.id !== 'log',
      forcedOff: env.MAIL_FORCE_OFF === 'true'
    }
  } catch {
    return { provider, ready: false, forcedOff: false }
  }
}

// Admins must be able to verify themselves before switching on required_write.
export function verificationAvailable(
  mail: z.infer<typeof mailSchema>,
  role: number
) {
  return (
    mail.enabled &&
    (mail.verification !== 'off' || role === Role.Admin) &&
    healthCheck().ready
  )
}
