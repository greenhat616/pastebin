'use client'

import createCache from '@emotion/cache'
import { CacheProvider } from '@emotion/react'
import { useServerInsertedHTML } from 'next/navigation'
import { useState, type ReactNode } from 'react'

// A streamed bell and inbox can hydrate after Emotion has moved inline
// <style> siblings to the head. Flush their rules outside the React subtree.
function createRegistry() {
  const cache = createCache({ key: 'pesto' })
  const pending = new Set<string>()
  if (typeof window === 'undefined') {
    cache.compat = true
    const insert = cache.insert
    cache.insert = (...args) => {
      const { name } = args[1]
      if (!cache.inserted[name]) pending.add(name)
      return insert(...args)
    }
  }

  return {
    cache,
    flush() {
      const names = Array.from(pending)
      pending.clear()
      if (!names.length) return null
      const css = names.map((name) => cache.inserted[name]).join('')
      return (
        <style
          data-emotion={[cache.key, ...names].join(' ')}
          dangerouslySetInnerHTML={{ __html: css }}
        />
      )
    }
  }
}

export function StyleRegistry({ children }: { children: ReactNode }) {
  const [registry] = useState(createRegistry)
  useServerInsertedHTML(registry.flush)
  return <CacheProvider value={registry.cache}>{children}</CacheProvider>
}
