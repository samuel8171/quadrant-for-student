import type { CSSProperties } from 'react'
import type { CategoryIconId } from '../../../shared/categories'

interface Props {
  icon: CategoryIconId
  size?: number
  className?: string
  style?: CSSProperties
}

/**
 * 16 枚专属分类几何图标：核心图形居中、轮廓分明，
 * 同时适配 12px 四象限实心小方块与 40–68px 周计划日视图水印。
 */
export default function CategoryIcon({ icon, size = 14, className, style }: Props): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
    >
      {icon === 'book' && (
        <>
          <path d="M5 4.2A2.2 2.2 0 0 1 7.2 2h10.8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H7.2A2.2 2.2 0 0 1 5 18.8V4.2Z" />
          <path d="M8.5 2v19" />
          <path d="M12 2v6.5l2-1.5 2 1.5V2" />
          <path d="M11.5 13h5M11.5 16.2h3.5" />
        </>
      )}
      {icon === 'dumbbell' && (
        <>
          <path d="M6.5 8v8M17.5 8v8M3.5 9.5v5M20.5 9.5v5" />
          <path d="M6.5 12h11" />
          <rect x="4.5" y="7" width="2" height="10" rx="1" fill="currentColor" stroke="none" />
          <rect x="17.5" y="7" width="2" height="10" rx="1" fill="currentColor" stroke="none" />
        </>
      )}
      {icon === 'gamepad' && (
        <>
          <path d="M6.5 8h11a4 4 0 0 1 3.9 4.8l-.8 3.6a2.4 2.4 0 0 1-4.1 1.1L14.8 16H9.2l-1.7 1.5a2.4 2.4 0 0 1-4.1-1.1l-.8-3.6A4 4 0 0 1 6.5 8Z" />
          <path d="M7.5 12h3M9 10.5v3" />
          <circle cx="15.2" cy="11.2" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="17.3" cy="12.9" r="0.9" fill="currentColor" stroke="none" />
        </>
      )}
      {icon === 'briefcase' && (
        <>
          <path d="M8.5 6.5V4.6A2.1 2.1 0 0 1 10.6 2.5h2.8a2.1 2.1 0 0 1 2.1 2.1v1.9" />
          <rect x="4" y="6.5" width="16" height="15" rx="2.8" />
          <path d="M4 12.2c2.5 1.4 5.2 2 8 2s5.5-.6 8-2" />
          <rect x="10.4" y="12.2" width="3.2" height="3.4" rx="0.8" />
        </>
      )}
      {icon === 'home' && (
        <>
          <path d="M3.5 10.8 12 4l8.5 6.8" />
          <path d="M6 9.2V19a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19V9.2" />
          <path d="M10 20.5v-5.5h4v5.5" />
        </>
      )}
      {icon === 'users' && (
        <>
          <circle cx="9.2" cy="8.5" r="3.2" />
          <path d="M3.5 19.5a5.7 5.7 0 0 1 11.4 0" />
          <circle cx="16.5" cy="9.5" r="2.4" />
          <path d="M16.5 14.3a4.3 4.3 0 0 1 4 4.2" />
        </>
      )}
      {icon === 'palette' && (
        <>
          <path d="M12 3.5a8.5 8.5 0 1 0 0 17h1.4a2.2 2.2 0 0 0 2-3.1 2 2 0 0 1 1.8-2.9h1.2A2.6 2.6 0 0 0 21 11.9C21 7.2 17 3.5 12 3.5Z" />
          <circle cx="8" cy="10" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="12" cy="7.8" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="16" cy="10" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="8.5" cy="14.5" r="1.2" fill="currentColor" stroke="none" />
        </>
      )}
      {icon === 'moon' && (
        <>
          <path d="M19.5 14.8A7.8 7.8 0 0 1 9.2 4.5a7.8 7.8 0 1 0 10.3 10.3Z" />
          <path d="M16.5 5.5v2M15.5 6.5h2" />
        </>
      )}
      {icon === 'code' && (
        <>
          <path d="m8 8-4.5 4L8 16" />
          <path d="m16 8 4.5 4L16 16" />
          <path d="m13.5 5.5-3 13" />
        </>
      )}
      {icon === 'music' && (
        <>
          <path d="M9.5 17.5V6.5l10-2v11" />
          <circle cx="7" cy="17.5" r="2.5" />
          <circle cx="17" cy="15.5" r="2.5" />
        </>
      )}
      {icon === 'utensils' && (
        <>
          <path d="M6 3.5v7M9 3.5v7M7.5 10.5v10" />
          <path d="M6 7.5h3" />
          <path d="M16.5 3.5v17M16.5 3.5c2.2 1 3 3.2 3 5.5s-1 3.5-3 4" />
        </>
      )}
      {icon === 'plane' && (
        <path d="M20.5 3.5 14 20.5l-2.8-6.7L4.5 11l16-7.5Z" />
      )}
      {icon === 'wallet' && (
        <>
          <rect x="3.5" y="6" width="17" height="13" rx="2.5" />
          <path d="M15.5 11h5v4h-5a2 2 0 0 1 0-4Z" />
          <path d="M6 6V5a1.5 1.5 0 0 1 1.5-1.5H17" />
        </>
      )}
      {icon === 'heart' && (
        <path d="M12 20.2s-7.5-4.8-8.8-9.2a4.8 4.8 0 0 1 8.8-3.6 4.8 4.8 0 0 1 8.8 3.6c-1.3 4.4-8.8 9.2-8.8 9.2Z" />
      )}
      {icon === 'star' && (
        <path d="m12 3.5 2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.8-5.4 2.8 1-6-4.3-4.2 6-.9L12 3.5Z" />
      )}
      {icon === 'flag' && (
        <>
          <path d="M6 20.5v-16" />
          <path d="M6 5h11.5l-2.3 4.2 2.3 4.3H6" />
        </>
      )}
    </svg>
  )
}
