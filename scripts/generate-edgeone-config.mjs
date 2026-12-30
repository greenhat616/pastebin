import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCHEDULE_NAME = 'cleanup-expired-pastes'
const DEFAULT_CRON_SCHEDULE = '5 0 * * *'

function resolveCronSchedule(raw) {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (!value) return DEFAULT_CRON_SCHEDULE
  const fields = value.split(/\s+/)
  if (fields.length !== 5) {
    throw new Error(
      `Invalid EDGEONE_CRON_SCHEDULE "${value}": expected a 5-field cron expression`
    )
  }
  return fields.join(' ')
}

/**
 * Generate `edgeone.json` with EdgeOne Makers scheduled task config when
 * `CRON_TASK_TOKEN` (or `CRON_SECRET`) is set in a non-Vercel environment.
 *
 * @param {{
 *   env?: NodeJS.ProcessEnv | Record<string, string | undefined>
 *   cwd?: string
 * }} [options]
 * @returns {{
 *   written: boolean
 *   filePath?: string
 *   reason?: 'vercel' | 'missing-token'
 * }}
 */
export function generateEdgeOneConfig({
  env = process.env,
  cwd = process.cwd()
} = {}) {
  const vercelFlag =
    typeof env.VERCEL === 'string' ? env.VERCEL.trim().toLowerCase() : ''
  if (vercelFlag === '1' || vercelFlag === 'true') {
    return { written: false, reason: 'vercel' }
  }

  const primaryToken =
    typeof env.CRON_TASK_TOKEN === 'string' ? env.CRON_TASK_TOKEN.trim() : ''
  const fallbackToken =
    typeof env.CRON_SECRET === 'string' ? env.CRON_SECRET.trim() : ''
  const token = primaryToken || fallbackToken

  if (!token) {
    return { written: false, reason: 'missing-token' }
  }

  const cron = resolveCronSchedule(env.EDGEONE_CRON_SCHEDULE)

  const config = {
    schedules: [
      {
        name: SCHEDULE_NAME,
        cron,
        path: '/api/task',
        method: 'POST',
        payload: {
          cron_secret: token
        },
        timezone: 'Asia/Shanghai'
      }
    ]
  }

  const filePath = path.join(cwd, 'edgeone.json')
  fs.writeFileSync(filePath, `${JSON.stringify(config, null, 2)}\n`, 'utf8')
  process.stdout.write(
    `[edgeone] Generated edgeone.json with schedule "${SCHEDULE_NAME}"\n`
  )

  return { written: true, filePath }
}

function isMainModule() {
  if (!process.argv[1]) return false
  try {
    const entryPath = fs.realpathSync(path.resolve(process.argv[1]))
    const currentPath = fs.realpathSync(fileURLToPath(import.meta.url))
    return entryPath === currentPath
  } catch {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  }
}

if (isMainModule()) {
  generateEdgeOneConfig()
}
