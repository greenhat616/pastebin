'use client'

import { ChakraProvider, defaultSystem } from '@chakra-ui/react'
import { domMax, LazyMotion, MotionConfig } from 'motion/react'
import { ColorModeProvider, type ColorModeProviderProps } from './color-mode'

export function Provider(props: ColorModeProviderProps) {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domMax} strict>
        <ChakraProvider value={defaultSystem}>
          <ColorModeProvider {...props} />
        </ChakraProvider>
      </LazyMotion>
    </MotionConfig>
  )
}
