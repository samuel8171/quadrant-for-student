import '../styles/responsive-buttons.css'

export interface ResponsiveLabelProps {
  /** 宽屏完整文字 */
  full: string
  /** 中窄屏缩略文字（可省略：省略时在缩略档保持完整文字，更窄时直接切换为仅图标档） */
  short?: string
}

/**
 * 三档自适应单行按钮文字容器（完整文字 -> 可选缩略文字 -> 仅图标）。
 * 档位由宿主工具栏的 CSS Container Query（container-type: inline-size）实时驱动，
 * 桌面缩窄窗口、平板分屏与手机竖屏统一按实际可用宽度切换，不换行、不截断。
 */
export default function ResponsiveLabel({ full, short }: ResponsiveLabelProps): JSX.Element {
  return (
    <span className="rbtn-labels" data-has-short={short !== undefined ? 'true' : 'false'}>
      <span className="rbtn-label-full">{full}</span>
      {short !== undefined && (
        <span className="rbtn-label-short" aria-hidden="true">
          {short}
        </span>
      )}
    </span>
  )
}
