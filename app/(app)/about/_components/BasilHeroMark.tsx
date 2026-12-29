'use client'

import { classNames } from '@/utils/helper'
import { chakra } from '@chakra-ui/react'
import { useEffect, useRef, useState } from 'react'
import styles from './BasilHeroMark.module.css'

type Props = {
  label: string
}

export function BasilHeroMark({ label }: Props) {
  const [bursting, setBursting] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current)
      }
    }
  }, [])

  const handleBurst = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
    }
    setBursting(false)
    requestAnimationFrame(() => {
      setBursting(true)
      timerRef.current = setTimeout(() => {
        setBursting(false)
      }, 740)
    })
  }

  return (
    <chakra.button
      type="button"
      aria-label={label}
      title={label}
      onClick={handleBurst}
      className={classNames(styles.markButton, bursting && styles.basilBurst)}
      display="inline-flex"
      alignItems="center"
      justifyContent="center"
      boxSize="11"
      rounded="xl"
      bg="teal.subtle"
      borderWidth="1px"
      borderColor="teal.muted"
      flexShrink={0}
      transition="border-color 180ms ease, background-color 180ms ease"
      _hover={{ borderColor: 'teal.solid' }}
      _focusVisible={{
        outline: '2px solid',
        outlineColor: 'teal.focusRing',
        outlineOffset: '2px'
      }}
    >
      <svg
        className={styles.basilSvg}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M5.2 19.6C8.1 17.5 10.6 15 12.7 11.9"
          stroke="#15803D"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M12.2 12.3C10.5 7.4 13.7 3.2 20 3.2C20.1 9.4 16.5 13.4 12.2 12.3Z"
          fill="#22C55E"
        />
        <path
          d="M12.2 12.3C14.7 10.1 17.2 7.2 19.4 3.9"
          stroke="#86EFAC"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <path
          d="M10.4 14.3C6.1 14.6 3.5 11.9 4.1 7.7C8.2 7.5 11.1 10.3 10.4 14.3Z"
          fill="#10B981"
        />
        <path
          d="M10.2 14.1C8.3 12.3 6.4 10.4 4.7 8.4"
          stroke="#A7F3D0"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
      </svg>
    </chakra.button>
  )
}
