import fs from 'node:fs'
import path from 'node:path'

/**
 * Normalize runtime mode string to 'development' | 'production' | 'test'.
 */
export function resolveRuntimeMode(input) {
  const normalized = (input ?? process.env.NODE_ENV ?? 'development')
    .trim()
    .toLowerCase()
  if (normalized === 'production' || normalized === 'prod') return 'production'
  if (normalized === 'test') return 'test'
  if (normalized === 'development' || normalized === 'dev' || !normalized) {
    return 'development'
  }
  throw new Error(
    `Invalid runtime mode "${input}". Expected "development", "production", or "test".`
  )
}

/**
 * Zero-dependency .env parser supporting comments, quotes, escaped newlines,
 * and optional `export ` prefixes.
 */
export function parseDotEnv(content) {
  const result = {}
  const lines = content.replace(/\r\n?/g, '\n').split('\n')

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed || trimmed.startsWith('#')) continue

    const line = trimmed.startsWith('export ')
      ? trimmed.slice(7).trim()
      : trimmed
    const eqIndex = line.indexOf('=')
    if (eqIndex <= 0) continue

    const key = line.slice(0, eqIndex).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key)) continue

    let value = line.slice(eqIndex + 1).trim()
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value
        .slice(1, -1)
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '\r')
        .replace(/\\t/g, '\t')
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\')
    } else if (
      value.startsWith("'") &&
      value.endsWith("'") &&
      value.length >= 2
    ) {
      value = value.slice(1, -1)
    } else {
      const commentIdx = value.indexOf(' #')
      if (commentIdx !== -1) {
        value = value.slice(0, commentIdx).trim()
      }
    }

    result[key] = value
  }

  return result
}

/**
 * Compute Next.js-compatible .env file priority list for a runtime mode.
 * Earlier files take precedence over later files; pre-existing env vars always win.
 */
export function getEnvFileCandidates(rootDir, mode) {
  const files = [`.env.${mode}.local`]
  if (mode !== 'test') {
    files.push('.env.local')
  }
  files.push(`.env.${mode}`, '.env')
  return files.map((file) => path.join(rootDir, file))
}

/**
 * Load layered .env files into `targetEnv` (defaults to `process.env`) without
 * overriding keys already set before loading.
 */
export function loadLayeredEnv({ rootDir, mode, targetEnv = process.env }) {
  const resolvedMode = resolveRuntimeMode(mode ?? targetEnv.NODE_ENV)
  const existingKeys = new Set(
    Object.keys(targetEnv).filter((key) => targetEnv[key] !== undefined)
  )
  const loadedKeys = new Set()
  const loadedFiles = []

  for (const filePath of getEnvFileCandidates(rootDir, resolvedMode)) {
    if (!fs.existsSync(filePath)) continue
    const parsed = parseDotEnv(fs.readFileSync(filePath, 'utf8'))
    loadedFiles.push(filePath)
    for (const [key, value] of Object.entries(parsed)) {
      if (existingKeys.has(key) || loadedKeys.has(key)) continue
      targetEnv[key] = value
      loadedKeys.add(key)
    }
  }

  return {
    mode: resolvedMode,
    loadedFiles
  }
}
