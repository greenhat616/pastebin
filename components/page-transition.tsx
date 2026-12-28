'use client'

import { MOTION_ENTER } from '@/libs/motion'
import { m } from 'motion/react'
import { ViewTransition, type ReactNode } from 'react'

type PageTransitionProps = {
  children: ReactNode
  className?: string
}

export function PageTransition({ children, className }: PageTransitionProps) {
  return (
    <ViewTransition>
      <m.div
        className={className}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={MOTION_ENTER}
      >
        {children}
      </m.div>
    </ViewTransition>
  )
}
