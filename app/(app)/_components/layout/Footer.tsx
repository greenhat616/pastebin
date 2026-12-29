'use client'

import {
  fetchHitokoto,
  formatHitokotoAttribution,
  type HitokotoQuote
} from '@/libs/hitokoto'
import { classNames } from '@/utils/helper'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import styles from './Footer.module.css'

type Props = {
  hitokotoApiUrl: string | null
}

type HitokotoState = 'loading' | 'ready' | 'hidden'

type FetchResultState = {
  url: string | null
  status: HitokotoState
  quote: HitokotoQuote | null
}

function BasilLeafIcon({ bursting }: { bursting: boolean }) {
  return (
    <span
      className={classNames(styles.basilWrap, bursting && styles.basilBurst)}
      aria-hidden="true"
    >
      <svg className={styles.basilSvg} viewBox="0 0 24 24" fill="none">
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
    </span>
  )
}

export function Footer({ hitokotoApiUrl }: Props) {
  const t = useTranslations()
  const locale = useLocale()
  const [fetchState, setFetchState] = useState<FetchResultState>(() => ({
    url: hitokotoApiUrl,
    status: hitokotoApiUrl ? 'loading' : 'hidden',
    quote: null
  }))
  const [refreshing, setRefreshing] = useState(false)
  const [basilBurst, setBasilBurst] = useState(false)
  const refreshAbortRef = useRef<AbortController | null>(null)
  const burstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!hitokotoApiUrl) return

    const controller = new AbortController()

    void fetchHitokoto(hitokotoApiUrl, { signal: controller.signal }).then(
      (result) => {
        if (controller.signal.aborted) return
        if (result) {
          setFetchState({
            url: hitokotoApiUrl,
            status: 'ready',
            quote: result
          })
        } else {
          setFetchState({
            url: hitokotoApiUrl,
            status: 'hidden',
            quote: null
          })
        }
      }
    )

    return () => {
      controller.abort()
    }
  }, [hitokotoApiUrl])

  useEffect(() => {
    return () => {
      refreshAbortRef.current?.abort()
      if (burstTimerRef.current) {
        clearTimeout(burstTimerRef.current)
      }
    }
  }, [])

  const status: HitokotoState = !hitokotoApiUrl
    ? 'hidden'
    : fetchState.url === hitokotoApiUrl
      ? fetchState.status
      : 'loading'
  const quote =
    hitokotoApiUrl && fetchState.url === hitokotoApiUrl
      ? fetchState.quote
      : null

  const handleRefresh = () => {
    if (!hitokotoApiUrl || refreshing) return

    refreshAbortRef.current?.abort()
    const controller = new AbortController()
    refreshAbortRef.current = controller
    setRefreshing(true)

    void fetchHitokoto(hitokotoApiUrl, { signal: controller.signal }).then(
      (result) => {
        if (controller.signal.aborted) return
        if (result) {
          setFetchState({
            url: hitokotoApiUrl,
            status: 'ready',
            quote: result
          })
        }
        setRefreshing(false)
      }
    )
  }

  const handleBasilBurst = () => {
    if (burstTimerRef.current) {
      clearTimeout(burstTimerRef.current)
    }
    setBasilBurst(false)
    requestAnimationFrame(() => {
      setBasilBurst(true)
      burstTimerRef.current = setTimeout(() => {
        setBasilBurst(false)
      }, 740)
    })
  }

  const showHitokotoSlot = status !== 'hidden'
  const attribution = quote ? formatHitokotoAttribution(quote, locale) : null

  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div
          className={classNames(
            styles.stacked,
            !showHitokotoSlot && styles.stackedSilent
          )}
        >
          {status === 'loading' && (
            <div
              className={styles.hitokotoSlot}
              aria-busy="true"
              aria-label={t('app.footer.hitokoto.loading')}
            >
              <div className={styles.skeleton}>
                <span className={styles.skelBar} style={{ width: 210 }} />
                <span
                  className={styles.skelBar}
                  style={{ width: 68, opacity: 0.72 }}
                />
              </div>
            </div>
          )}

          {status === 'ready' && quote && (
            <div className={styles.hitokotoSlot}>
              <button
                type="button"
                className={classNames(
                  styles.hitokotoBtn,
                  refreshing && styles.hitokotoFading
                )}
                onClick={handleRefresh}
                disabled={refreshing}
                aria-label={t('app.footer.hitokoto.refresh')}
                title={t('app.footer.hitokoto.refresh')}
              >
                <span className={styles.hitokotoTextWrap}>
                  <span>{quote.text}</span>
                  {attribution && (
                    <span className={styles.hitokotoFrom}>{attribution}</span>
                  )}
                </span>
                <span
                  className={classNames(
                    styles.refreshIcon,
                    refreshing && styles.refreshSpinning
                  )}
                  aria-hidden="true"
                >
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                    <path d="M3 3v5h5" />
                    <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                    <path d="M16 16h5v5" />
                  </svg>
                </span>
              </button>
            </div>
          )}

          <div className={styles.bottomRow}>
            <button
              type="button"
              className={styles.copyBadge}
              onClick={handleBasilBurst}
            >
              <span>{t('app.footer.copyright.prefix')}</span>
              <BasilLeafIcon bursting={basilBurst} />
              <span>{t('app.footer.copyright.suffix')}</span>
              <span className={styles.copySep} aria-hidden="true">
                ·
              </span>
              <span className={styles.copyBrand}>{t('app.name')}</span>
            </button>

            <a
              href="https://github.com/greenhat616/pesto"
              target="_blank"
              rel="noopener noreferrer"
              className={styles.footerLink}
            >
              GitHub
            </a>
          </div>
        </div>
      </div>
    </footer>
  )
}
