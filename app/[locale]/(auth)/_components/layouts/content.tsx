'use client'

import { MOTION_EASE } from '@/libs/motion'
import { classNames } from '@/utils/helper'
import { m } from 'motion/react'
import React from 'react'

type Props = {
  className?: string
  children: React.ReactNode
}

export default function Content(props: Props) {
  return (
    <m.div
      className={classNames(props.className)}
      initial={{ opacity: 0, y: 12, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.24, ease: MOTION_EASE }}
    >
      {props.children}
    </m.div>
  )
}
