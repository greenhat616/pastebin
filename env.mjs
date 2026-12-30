import { createEnv } from '@t3-oss/env-nextjs'
import { z } from 'zod'

export const env = createEnv({
  /*
   * Shared environment variables available on both client and server.
   */
  shared: {
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development')
  },
  /*
   * Serverside Environment variables, not available on the client.
   * Will throw if you access these variables on the client.
   */
  server: {
    // Server-only opt-in. Rotate the epoch to invalidate daily forecasts.
    WEATHER_ENABLED: z.enum(['true', 'false']).default('false'),
    QWEATHER_API_HOST: z.string().optional(),
    QWEATHER_API_KEY: z.string().optional(),
    WEATHER_CACHE_EPOCH: z.string().default('1'),
    ADMIN_CONSOLE_ENABLED: z.enum(['true', 'false']).default('false'),
    ADMIN_WRITES_ENABLED: z.enum(['true', 'false']).default('false'),
    COMMENTS_PROVIDER: z
      .enum(['builtin', 'artalk', 'giscus', 'custom', 'none'])
      .default('builtin'),
    // 预留外部 Provider 服务端白名单配置（本期仅实装 builtin + none）
    COMMENTS_GISCUS_REPO: z.string().optional(),
    COMMENTS_GISCUS_REPO_ID: z.string().optional(),
    COMMENTS_GISCUS_CATEGORY_ID: z.string().optional(),
    COMMENTS_ARTALK_SERVER: z.url().optional(),
    COMMENTS_ARTALK_SITE: z.string().optional(),
    DB_ADAPTER: z
      .enum(['postgresql', 'mongodb', 'mysql'])
      .default('postgresql'),
    PASTE_STORAGE_LEGACY_WRITES: z.enum(['true', 'false']).optional(),
    PG_URL: z.url().optional(),
    PG_DIRECT_URL: z.url().optional(),
    PG_POOL_MAX: z.coerce.number().int().positive().default(10),
    CRON_TASK_TOKEN: z.string().optional(),
    BETTER_AUTH_SECRET: z.string().min(1).optional(),
    BETTER_AUTH_URL: z.url().optional(),
    NEXTAUTH_URL: z.url().optional(),
    NEXTAUTH_SECRET: z.string().min(1).optional(),
    AUTH_GITHUB_ID: z.string().min(1).optional(),
    AUTH_GITHUB_SECRET: z.string().min(1).optional(),
    AUTH_GOOGLE_ID: z.string().min(1).optional(),
    AUTH_GOOGLE_SECRET: z.string().min(1).optional(),
    CAPTCHA_PROVIDER: z.enum(['turnstile', 'none']).optional(),
    CAPTCHA_ALLOWED_HOSTS: z.string().optional(),
    // Password sign-in can only be enabled by the audited admin test flow.
    CAPTCHA_REQUIRED_ACTIONS: z
      .string()
      .refine(
        (value) =>
          !value
            .split(',')
            .some((action) => action.trim() === 'login_password'),
        'Enable login_password in Admin after a successful test'
      )
      .optional(),
    CAPTCHA_BINDING_SECRET: z.string().optional(),
    CAPTCHA_RATE_SECRET: z.string().optional(),
    TURNSTILE_SITE_KEY: z.string().optional(),
    TURNSTILE_SECRET_KEY: z.string().optional(),
    MAIL_PROVIDER: z
      .enum(['resend', 'aliyun', 'ses', 'mailgun', 'none', 'log'])
      .optional(),
    MAIL_FORCE_OFF: z.enum(['true', 'false']).default('false'),
    ALIYUN_DM_REGION: z.string().optional(),
    ALIYUN_DM_ACCESS_KEY_ID: z.string().optional(),
    ALIYUN_DM_ACCESS_KEY_SECRET: z.string().optional(),
    ALIYUN_DM_SECURITY_TOKEN: z.string().optional(),
    SES_REGION: z.string().optional(),
    SES_ACCESS_KEY_ID: z.string().optional(),
    SES_SECRET_ACCESS_KEY: z.string().optional(),
    SES_SESSION_TOKEN: z.string().optional(),
    MAILGUN_REGION: z.string().optional(),
    MAILGUN_DOMAIN: z.string().optional(),
    MAILGUN_API_KEY: z.string().optional(),
    RESEND_API_KEY: z.string().min(1).optional(),
    EMAIL_FROM: z.string().min(1).optional(),
    HITOKOTO_API_URL: z.string().optional(),
    BLOG_URL: z.string().optional()
  },
  /*
   * Environment variables available on the client (and server).
   *
   * 💡 You'll get type errors if these are not prefixed with NEXT_PUBLIC_.
   */
  client: {
    NEXT_PUBLIC_APP_URL: z.url({ protocol: /^https?$/ }),
    NEXT_PUBLIC_AUTH_GRAVATAR_MIRROR: z
      .url()
      .optional()
      .default('https://cravatar.cn/avatar/{hash}?d=mm&s=500'),
    NEXT_PUBLIC_HITOKOTO_API_URL: z.string().optional(),
    NEXT_PUBLIC_BLOG_URL: z.string().optional()
  },
  /*
   * Due to how Next.js bundles environment variables on Edge and Client,
   * we need to manually destructure them to make sure all are included in bundle.
   *
   * 💡 You'll get type errors if not all variables from `server` & `client` are included here.
   */
  runtimeEnv: {
    WEATHER_ENABLED: process.env.WEATHER_ENABLED,
    QWEATHER_API_HOST: process.env.QWEATHER_API_HOST,
    QWEATHER_API_KEY: process.env.QWEATHER_API_KEY,
    WEATHER_CACHE_EPOCH: process.env.WEATHER_CACHE_EPOCH,
    ADMIN_CONSOLE_ENABLED: process.env.ADMIN_CONSOLE_ENABLED,
    ADMIN_WRITES_ENABLED: process.env.ADMIN_WRITES_ENABLED,
    COMMENTS_PROVIDER: process.env.COMMENTS_PROVIDER,
    COMMENTS_GISCUS_REPO: process.env.COMMENTS_GISCUS_REPO,
    COMMENTS_GISCUS_REPO_ID: process.env.COMMENTS_GISCUS_REPO_ID,
    COMMENTS_GISCUS_CATEGORY_ID: process.env.COMMENTS_GISCUS_CATEGORY_ID,
    COMMENTS_ARTALK_SERVER: process.env.COMMENTS_ARTALK_SERVER,
    COMMENTS_ARTALK_SITE: process.env.COMMENTS_ARTALK_SITE,
    NODE_ENV: process.env.NODE_ENV,
    DB_ADAPTER: process.env.DB_ADAPTER,
    PASTE_STORAGE_LEGACY_WRITES: process.env.PASTE_STORAGE_LEGACY_WRITES,
    PG_URL: process.env.PG_URL,
    PG_DIRECT_URL: process.env.PG_DIRECT_URL,
    PG_POOL_MAX: process.env.PG_POOL_MAX,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    NEXTAUTH_URL: process.env.NEXTAUTH_URL,
    NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
    AUTH_GITHUB_ID: process.env.AUTH_GITHUB_ID,
    AUTH_GITHUB_SECRET: process.env.AUTH_GITHUB_SECRET,
    AUTH_GOOGLE_ID: process.env.AUTH_GOOGLE_ID,
    AUTH_GOOGLE_SECRET: process.env.AUTH_GOOGLE_SECRET,
    CAPTCHA_PROVIDER: process.env.CAPTCHA_PROVIDER,
    CAPTCHA_ALLOWED_HOSTS: process.env.CAPTCHA_ALLOWED_HOSTS,
    CAPTCHA_REQUIRED_ACTIONS: process.env.CAPTCHA_REQUIRED_ACTIONS,
    CAPTCHA_BINDING_SECRET: process.env.CAPTCHA_BINDING_SECRET,
    CAPTCHA_RATE_SECRET: process.env.CAPTCHA_RATE_SECRET,
    TURNSTILE_SITE_KEY: process.env.TURNSTILE_SITE_KEY,
    TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
    MAIL_PROVIDER: process.env.MAIL_PROVIDER,
    MAIL_FORCE_OFF: process.env.MAIL_FORCE_OFF,
    ALIYUN_DM_REGION: process.env.ALIYUN_DM_REGION,
    ALIYUN_DM_ACCESS_KEY_ID: process.env.ALIYUN_DM_ACCESS_KEY_ID,
    ALIYUN_DM_ACCESS_KEY_SECRET: process.env.ALIYUN_DM_ACCESS_KEY_SECRET,
    ALIYUN_DM_SECURITY_TOKEN: process.env.ALIYUN_DM_SECURITY_TOKEN,
    SES_REGION: process.env.SES_REGION,
    SES_ACCESS_KEY_ID: process.env.SES_ACCESS_KEY_ID,
    SES_SECRET_ACCESS_KEY: process.env.SES_SECRET_ACCESS_KEY,
    SES_SESSION_TOKEN: process.env.SES_SESSION_TOKEN,
    MAILGUN_REGION: process.env.MAILGUN_REGION,
    MAILGUN_DOMAIN: process.env.MAILGUN_DOMAIN,
    MAILGUN_API_KEY: process.env.MAILGUN_API_KEY,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
    HITOKOTO_API_URL: process.env.HITOKOTO_API_URL,
    BLOG_URL: process.env.BLOG_URL,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_AUTH_GRAVATAR_MIRROR:
      process.env.NEXT_PUBLIC_AUTH_GRAVATAR_MIRROR,
    NEXT_PUBLIC_HITOKOTO_API_URL: process.env.NEXT_PUBLIC_HITOKOTO_API_URL,
    NEXT_PUBLIC_BLOG_URL: process.env.NEXT_PUBLIC_BLOG_URL,
    CRON_TASK_TOKEN:
      process.env.CRON_SECRET || // This is provided by Vercel
      process.env.CRON_TASK_TOKEN // This is provided by us, to customize the token
  },
  emptyStringAsUndefined: true,
  skipValidation: Boolean(process.env.SKIP_ENV_VALIDATION)
})
