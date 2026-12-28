import fs from 'node:fs'
import path from 'node:path'

/**
 * Locate the project root containing `prisma.config.ts` or `prisma/`.
 */
export function findProjectRoot(startDir = process.cwd()) {
  let current = path.resolve(startDir)
  while (true) {
    if (
      fs.existsSync(path.join(current, 'prisma.config.ts')) ||
      fs.existsSync(path.join(current, 'prisma'))
    ) {
      return current
    }
    const parent = path.dirname(current)
    if (parent === current) {
      return path.resolve(startDir)
    }
    current = parent
  }
}

/**
 * Discover available Prisma database adapters under `<rootDir>/prisma/<adapter>/schema.prisma`.
 */
export function discoverDrivers(rootDir) {
  const prismaDir = path.join(rootDir, 'prisma')
  if (!fs.existsSync(prismaDir)) return []

  return fs
    .readdirSync(prismaDir, { withFileTypes: true })
    .filter((entry) => {
      if (!entry.isDirectory()) return false
      return fs.existsSync(path.join(prismaDir, entry.name, 'schema.prisma'))
    })
    .map((entry) => entry.name)
    .sort()
}

/**
 * Resolve which database driver(s) should be targeted by the command.
 */
export function resolveTargetDrivers({
  drivers,
  adapter,
  env = process.env,
  all = false,
  defaultAdapter = 'postgresql'
}) {
  if (drivers.length === 0) {
    throw new Error(
      'No Prisma drivers found under prisma/<adapter>/schema.prisma.'
    )
  }

  if (all) {
    return drivers
  }

  const requested = (adapter ?? env.DB_ADAPTER ?? '').trim()
  const selected =
    requested ||
    (drivers.includes(defaultAdapter) ? defaultAdapter : drivers[0])

  if (!drivers.includes(selected)) {
    throw new Error(
      `Unsupported DB_ADAPTER "${selected}". Supported drivers: ${drivers.join(', ')}.`
    )
  }

  return [selected]
}
