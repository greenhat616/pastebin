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
  serverExternalPackages: ['@node-rs/argon2', 'shiki'],
  outputFileTracingExcludes: {
    '**': [
      // Build-time bundler (next-rspack / @rspack) traced via next-server dev/build paths
      '**/node_modules/next-rspack',
      '**/node_modules/next-rspack/**/*',
      '**/node_modules/@next/rspack-*',
      '**/node_modules/@next/rspack-*/**/*',
      '**/node_modules/@rspack/*',
      '**/node_modules/@rspack/**/*',
      // Build-time React Compiler & Babel plugins
      '**/node_modules/babel-plugin-react-compiler',
      '**/node_modules/babel-plugin-react-compiler/**/*',
      '**/node_modules/@babel/*',
      '**/node_modules/@babel/**/*',
      // Build-time compilers / CLI tooling
      '**/node_modules/@swc/core*',
      '**/node_modules/@swc/core*/**/*',
      '**/node_modules/esbuild*',
      '**/node_modules/esbuild*/**/*',
      '**/node_modules/typescript',
      '**/node_modules/typescript/**/*',
      '**/node_modules/prisma',
      '**/node_modules/prisma/**/*',
      '**/node_modules/@prisma/engines',
      '**/node_modules/@prisma/engines/**/*',
      // Build-time PostCSS / browserslist data
      '**/node_modules/caniuse-lite',
      '**/node_modules/caniuse-lite/**/*',
      '**/node_modules/baseline-browser-mapping',
      '**/node_modules/baseline-browser-mapping/**/*',
      // Image optimization (next/image is unused; Vercel & EdgeOne handle images externally)
      '**/node_modules/sharp',
      '**/node_modules/sharp/**/*',
      '**/node_modules/@img/sharp*',
      '**/node_modules/@img/sharp*/**/*',
      '**/node_modules/@img/colour',
      '**/node_modules/@img/colour/**/*',
      // Unused Shiki themes (only 'nord' and 'min-light' are used) & TypeScript decls
      '**/node_modules/@shikijs/themes/dist/!(nord|min-light).*',
      '**/*.d.mts'
    ]
  },
  experimental: {
    optimizePackageImports: ['@chakra-ui/react']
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
