export type WindowControl = 'minimize' | 'toggle-maximize' | 'close'

export interface WindowControlsApi {
  run(control: WindowControl): void
  isMaximized(): Promise<boolean>
  onMaximizedChange(listener: (maximized: boolean) => void): () => void
  /**
   * 同步 nativeTheme 与原生窗口底色。传的是**模式**而不是解析结果：
   * themeSource 会反过来决定渲染进程的 prefers-color-scheme，
   * 「跟随系统」时若写死 light/dark，系统切换就再也传不进来。
   */
  setTheme?(mode: 'system' | 'light' | 'dark', background: string): void
  setIcon?(style: 'modern' | 'classic'): void
}
