import { useEffect, useState } from 'react'
import { MOBILE_BREAKPOINT, isMobileViewport } from '../lib/responsiveLayout'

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
