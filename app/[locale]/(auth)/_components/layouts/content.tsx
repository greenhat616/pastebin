'use client'

import { classNames } from '@/utils/helper'
import { motion } from 'motion/react'
import React from 'react'

type Props = {
  className?: string
  children: React.ReactNode
}

export default function Content(props: Props) {
  return (
    <motion.div
      className={classNames(props.className)}
      initial={{ opacity: 0, y: 12, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
    >
      {props.children}
    </motion.div>
  )
}
