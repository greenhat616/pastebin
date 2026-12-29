const withRspack =
  process.env.NEXT_RSPACK === 'true' || process.env.TURBOPACK === 'auto'
    ? require('next-rspack')
    : (config) => config
const withBundleAnalyzer =
  process.env.ANALYZE === 'true'
    ? require('@next/bundle-analyzer')({
        enabled: true
      })
    : (config) => config
const withNextIntl = require('next-intl/plugin')('./libs/i18n.tsx')

import('./env.mjs')

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  reactCompiler: true,
  cacheComponents: true,
  partialPrefetching: true,
  skipTrailingSlashRedirect: true,
  serverExternalPackages: ['@node-rs/argon2'],
  experimental: {
    optimizePackageImports: ['shiki', '@chakra-ui/react']
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**'
      }
    ],
    dangerouslyAllowSVG: true
  }
}

module.exports = withRspack(withBundleAnalyzer(withNextIntl(nextConfig)))
