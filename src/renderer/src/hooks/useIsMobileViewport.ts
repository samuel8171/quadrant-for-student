import { useEffect, useState } from 'react'
import { MOBILE_BREAKPOINT, isMobileViewport } from '../lib/responsiveLayout'

/** Pure check for mobile portrait viewport (<= 767px width AND height >= width). */
export function isMobilePortraitViewport(): boolean {
  if (typeof window === 'undefined') return false
  return window.innerWidth <= MOBILE_BREAKPOINT && window.innerHeight >= window.innerWidth
}

/** Reactive hook tracking whether the viewport matches the mobile breakpoint (<= 767px). */
export function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(isMobileViewport)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT}px)`)
    const update = (): void => setIsMobile(mq.matches)
    update()
    mq.addEventListener?.('change', update)
    window.addEventListener('resize', update)
    return () => {
      mq.removeEventListener?.('change', update)
      window.removeEventListener('resize', update)
    }
  }, [])

  return isMobile
}

/**
 * Reactive hook tracking mobile portrait orientation (`<= 767px` AND portrait).
 * Used to route global modals & event menus into DawnUI BottomSheet10 strictly on
 * mobile portrait without affecting desktop or landscape layouts.
 */
export function useIsMobilePortrait(): boolean {
  const [portrait, setPortrait] = useState<boolean>(isMobilePortraitViewport)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const update = (): void => setPortrait(isMobilePortraitViewport())
    update()
    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT}px) and (orientation: portrait)`)
        : null
    mq?.addEventListener?.('change', update)
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      mq?.removeEventListener?.('change', update)
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [])

  return portrait
}
