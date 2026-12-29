'use client'

import { useRouter } from '@/libs/navigation'
import { classNames } from '@/utils/helper'
import { Button, type ButtonProps } from '@chakra-ui/react'

export type Props = {
  className?: string
  children: React.ReactNode
} & ButtonProps

export default function GoBackButton(props: Props) {
  const router = useRouter()

  return (
    <Button
      className={classNames(props.className)}
      colorScheme="blackAlpha"
      onClick={() => router.back()}
      {...props}
    >
      {props.children}
    </Button>
  )
}
