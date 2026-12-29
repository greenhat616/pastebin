'use client'

import {
  ChakraProvider,
  createSystem,
  defaultConfig,
  defineConfig
} from '@chakra-ui/react'
import { domMax, LazyMotion, MotionConfig } from 'motion/react'
import { ColorModeProvider, type ColorModeProviderProps } from './color-mode'

const FIELD_FOCUS_STYLE = {
  _hover: {
    borderColor: 'border.emphasized'
  },
  _focus: {
    outline: 'none'
  },
  _focusVisible: {
    outline: 'none',
    borderColor: 'var(--focus-color)',
    boxShadow:
      '0 0 0 1px var(--focus-color), 0 0 0 3px color-mix(in srgb, var(--focus-color) 22%, transparent)'
  }
} as const

export const pestoSystem = createSystem(
  defaultConfig,
  defineConfig({
    theme: {
      semanticTokens: {
        colors: {
          gray: {
            focusRing: {
              value: {
                _light: '{colors.teal.600}',
                _dark: '{colors.teal.500}'
              }
            }
          },
          teal: {
            focusRing: {
              value: {
                _light: '{colors.teal.600}',
                _dark: '{colors.teal.500}'
              }
            }
          }
        }
      },
      recipes: {
        input: {
          base: {
            '--focus-color': 'colors.teal.focusRing',
            _invalid: {
              '--focus-color': 'colors.border.error',
              focusRingColor: 'var(--error-color)',
              borderColor: 'var(--error-color)'
            }
          },
          variants: {
            variant: {
              outline: FIELD_FOCUS_STYLE,
              subtle: FIELD_FOCUS_STYLE
            }
          }
        },
        textarea: {
          base: {
            '--focus-color': 'colors.teal.focusRing',
            _invalid: {
              '--focus-color': 'colors.border.error',
              focusRingColor: 'var(--error-color)',
              borderColor: 'var(--error-color)'
            }
          },
          variants: {
            variant: {
              outline: FIELD_FOCUS_STYLE,
              subtle: FIELD_FOCUS_STYLE
            }
          }
        }
      },
      slotRecipes: {
        nativeSelect: {
          slots: ['root', 'field', 'indicator'],
          base: {
            field: {
              '--focus-color': 'colors.teal.focusRing',
              _invalid: {
                '--focus-color': 'colors.border.error',
                focusRingColor: 'var(--error-color)',
                borderColor: 'var(--error-color)'
              },
              ...FIELD_FOCUS_STYLE
            }
          }
        }
      }
    }
  })
)

export function Provider(props: ColorModeProviderProps) {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domMax} strict>
        <ChakraProvider value={pestoSystem}>
          <ColorModeProvider {...props} />
        </ChakraProvider>
      </LazyMotion>
    </MotionConfig>
  )
}
