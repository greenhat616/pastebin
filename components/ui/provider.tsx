'use client'

import { ChakraProvider, defaultSystem } from '@chakra-ui/react'
import { MotionConfig } from 'motion/react'
import { ColorModeProvider, type ColorModeProviderProps } from './color-mode'

export function Provider(props: ColorModeProviderProps) {
  return (
    <MotionConfig reducedMotion="user">
      <ChakraProvider value={defaultSystem}>
        <ColorModeProvider {...props} />
      </ChakraProvider>
    </MotionConfig>
  )
}
