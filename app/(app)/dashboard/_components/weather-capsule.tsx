'use client'

import { toaster } from '@/components/ui/toaster'
import type { Forecast } from '@/libs/weather/cache'
import { cities, cityById, normalize } from '@/libs/weather/cities'
import type { WeatherAccount } from '@/libs/weather/preferences'
import { isDaytime } from '@/libs/weather/time'
import {
  Box,
  Button,
  Flex,
  IconButton,
  Input,
  Link,
  Popover,
  Portal,
  Text
} from '@chakra-ui/react'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import {
  HiOutlineMapPin,
  HiOutlineXMark,
  HiOutlineMoon,
  HiOutlineSun,
  HiOutlineCloud
} from 'react-icons/hi2'
import { persist, useWeather, type Choice } from './weather-preferences'

type Result = ({ cityId: string } & Forecast) | { cityId: null }

function useForecast(cityId: string | null | undefined) {
  const [result, setResult] = useState<Result>()
  const [day, setDay] = useState(false)
  useEffect(() => {
    if (cityId === undefined) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    let controller: AbortController
    async function refresh() {
      controller = new AbortController()
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(2000)
      ])
      try {
        const res = await fetch(
          '/api/dashboard/weather' + (cityId ? '?cityId=' + cityId : ''),
          { signal, cache: 'no-store' }
        )
        if (res.status !== 200) throw new Error()
        const value: Result = await res.json()
        if (!active || signal.aborted) return
        if (value.cityId !== null) {
          const city = cityById(value.cityId)
          if (!city || value.expiresAt <= Date.now()) throw new Error()
          const tick = () => {
            const now = Date.now()
            if (now >= value.expiresAt) {
              setResult(undefined)
              void refresh()
              return
            }
            setDay(isDaytime(city.zone, now))
            timer = setTimeout(
              tick,
              Math.min(value.expiresAt - now, 60000 - (now % 60000))
            )
          }
          tick()
        }
        setResult(value)
      } catch {
        if (active) setResult(undefined)
      }
    }
    void refresh()
    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [cityId])
  return { result, day }
}

// Localize the shared forecast without splitting the cache by language.
function english(code: number, day: boolean) {
  if (code === 100 || code === 150) return day ? 'Sunny' : 'Clear'
  if (code === 104) return 'Overcast'
  if (code === 313) return 'Freezing rain'
  if (code < 200) return 'Cloudy'
  if (code >= 302 && code <= 304) return 'Thunderstorms'
  if (code >= 300 && code < 400) return 'Rain'
  if (code >= 404 && code <= 406) return 'Sleet'
  if (code >= 400 && code < 500) return 'Snow'
  if (code === 503 || code === 508) return 'Sand'
  if (code === 504 || code === 507) return 'Dust'
  if (code === 900) return 'Hot'
  if (code === 901) return 'Cold'
  if ([502, 511, 512, 513].includes(code)) return 'Haze'
  if (code >= 500 && code < 600) return 'Fog'
  return 'Unknown'
}

export default function Capsule({ account }: { account: WeatherAccount }) {
  const choice = useWeather(account)
  const { result, day } = useForecast(
    choice?.enabled ? choice.cityId : undefined
  )
  const t = useTranslations('dashboard.weather')
  const en = useLocale() === 'en'
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [saving, setSaving] = useState(false)
  async function update(value: Choice) {
    setSaving(true)
    try {
      await persist(account.userId, value)
      setOpen(false)
    } catch {
      toaster.create({ title: t('failed'), type: 'error' })
    } finally {
      setSaving(false)
    }
  }
  if (!choice?.enabled || !result) return null
  const city = result.cityId === null ? null : cityById(result.cityId)
  const condition =
    result.cityId !== null ? (day ? result.day : result.night) : null
  const code = Number(condition?.code)
  const Icon = !city
    ? HiOutlineMapPin
    : code === 100 || code === 150
      ? day
        ? HiOutlineSun
        : HiOutlineMoon
      : HiOutlineCloud
  const search = normalize(query)
  const matches = !open
    ? []
    : cities.filter((c) =>
        [c.zh, c.en, ...c.aliases].some((n) => normalize(n).includes(search))
      )
  const hide = () => update({ ...choice, enabled: false })
  return (
    <Flex
      align="center"
      justify={{ base: 'start', lg: 'end' }}
      gap="2"
      h="full"
      maxW="full"
    >
      <Flex
        borderWidth="1px"
        bg="bg.panel"
        rounded="full"
        align="center"
        minW="0"
      >
        <Popover.Root
          open={open}
          lazyMount
          unmountOnExit
          positioning={{ placement: 'bottom-end' }}
          onOpenChange={(e) => {
            setOpen(e.open)
            setQuery('')
          }}
        >
          <Popover.Trigger asChild>
            <Button
              disabled={saving}
              variant="ghost"
              size="sm"
              rounded="full"
              minW="0"
              gap="1.5"
            >
              <Box color={Icon === HiOutlineSun ? 'orange.fg' : 'teal.fg'}>
                <Icon />
              </Box>
              {result.cityId !== null && city ? (
                <>
                  <Text as="span" truncate>
                    {en ? city.en : city.zh} ·{' '}
                    {en ? english(code, day) : condition?.text}
                  </Text>
                  <Text as="span" fontVariantNumeric="tabular-nums">
                    {result.high}° / {result.low}°
                  </Text>
                  <Text as="span" color="teal.fg" fontSize="xs" hideBelow="sm">
                    {t('change')}
                  </Text>
                </>
              ) : (
                t('choose')
              )}
            </Button>
          </Popover.Trigger>
          <Portal>
            <Popover.Positioner>
              <Popover.Content
                w="72"
                maxW="calc(100vw - 2rem)"
                rounded="xl"
                shadow="lg"
                p="3"
                gap="2"
                aria-label={t('choose')}
              >
                <Input
                  size="sm"
                  rounded="md"
                  placeholder={t('search')}
                  aria-label={t('search')}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <Box overflowY="auto" maxH="52">
                  {matches.map((c) => (
                    <Button
                      w="full"
                      size="sm"
                      justifyContent="space-between"
                      key={c.id}
                      disabled={saving}
                      variant={choice.cityId === c.id ? 'subtle' : 'ghost'}
                      onClick={() => update({ ...choice, cityId: c.id })}
                    >
                      {en ? c.en : c.zh}
                      <Text as="span" color="fg.muted" fontSize="xs">
                        {en ? c.zh : c.en}
                      </Text>
                    </Button>
                  ))}
                  {!matches.length && (
                    <Text p="2" color="fg.muted" fontSize="sm">
                      {t('empty')}
                    </Text>
                  )}
                </Box>
                <Flex justify="space-between" borderTopWidth="1px" pt="2">
                  <Button
                    size="xs"
                    variant="ghost"
                    colorPalette="teal"
                    disabled={saving}
                    onClick={() => update({ ...choice, cityId: null })}
                  >
                    {t('auto')}
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={saving}
                    onClick={hide}
                  >
                    {t('hide')}
                  </Button>
                </Flex>
                <Link
                  href="https://www.geonames.org/"
                  fontSize="xs"
                  color="fg.muted"
                >
                  GeoNames · CC BY 4.0
                </Link>
              </Popover.Content>
            </Popover.Positioner>
          </Portal>
        </Popover.Root>
        {!city && (
          <IconButton
            me="1"
            variant="ghost"
            rounded="full"
            size="xs"
            disabled={saving}
            aria-label={t('hide')}
            onClick={hide}
          >
            <HiOutlineXMark />
          </IconButton>
        )}
      </Flex>
      {city && (
        <Link
          href="https://www.qweather.com"
          whiteSpace="nowrap"
          color="fg.muted"
          fontSize="xs"
        >
          {t('source')}
        </Link>
      )}
    </Flex>
  )
}
