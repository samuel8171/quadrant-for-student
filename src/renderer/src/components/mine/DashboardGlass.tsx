/**
 * 仪表盘卡片的玻璃材质已与其余页面面板统一（见 `page-glass.css` 与 `theme-light.css`），
 * 不再单独挂载第二层 `background-attachment: fixed` 遮罩节点，消除桌面端与网页端的偏移差异。
 */
export default function DashboardGlass(): JSX.Element | null {
  return null
}
