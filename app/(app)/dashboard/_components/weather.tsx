'use client'
import type { WeatherAccount } from '@/libs/weather/preferences'
import dynamic from 'next/dynamic'
import { Box } from '@chakra-ui/react'

const Capsule = dynamic(() => import('./weather-capsule'), { ssr: false })

export default function Weather({ account }: { account: WeatherAccount }) {
  return (
    <Box
      h="10"
      minW="0"
      w={{ base: 'full', lg: 'min(24rem, 52%)' }}
      flexShrink="0"
    >
      <Capsule account={account} />
    </Box>
  )
}
