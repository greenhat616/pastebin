/* eslint-disable @typescript-eslint/no-require-imports */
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

module.exports = withBundleAnalyzer(withNextIntl(nextConfig))
