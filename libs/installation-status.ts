// Providers must reflect first registration and last-user deletion immediately.
// Only the Node DAL may access the database. Never cache this in Blob or KV.
export interface InstallationStatusProvider {
  needsSetup(): Promise<boolean>
}

export function httpInstallationStatus(
  origin: string
): InstallationStatusProvider {
  // Use the configured deployment, never a client-supplied Host header.
  const url = new URL('/api/installation', origin)
  return {
    async needsSetup() {
      const response = await fetch(url, {
        cache: 'no-store',
        redirect: 'error'
      })
      if (!response.ok) throw new Error('Installation check failed')
      const setup: unknown = await response.json()
      if (typeof setup !== 'boolean')
        throw new Error('Invalid installation status')
      return setup
    }
  }
}

export async function needsSetup() {
  // The build-time branch keeps the entire Node dependency tree out of Edge.
  const provider: InstallationStatusProvider =
    process.env.PESTO_INSTALLATION_PROVIDER === 'http'
      ? httpInstallationStatus(process.env.NEXT_PUBLIC_APP_URL!)
      : await import('@/libs/dal/installation')
  return provider.needsSetup()
}
