'use client'

import { Box, Skeleton } from '@chakra-ui/react'
import { useInView } from 'motion/react'
import dynamic from 'next/dynamic'
import { useRef, type ComponentProps } from 'react'

const Editor = dynamic(() => import('./BuiltinComposerEditor'), {
  ssr: false,
  loading: () => <Skeleton height="10rem" rounded="md" />
})

// Long gists can put the composer far below the fold.
export default function BuiltinComposerLazy(
  props: ComponentProps<typeof Editor>
) {
  const ref = useRef<HTMLDivElement>(null)
  const nearby = useInView(ref, { once: true, margin: '480px' })
  return (
    <Box ref={ref} minW="0">
      {nearby || props.lines || props.edit || props.replyId ? (
        <Editor {...props} />
      ) : (
        <Skeleton height="10rem" rounded="md" />
      )}
    </Box>
  )
}
