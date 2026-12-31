import { OverlayScrollbars, type PartialOptions } from 'overlayscrollbars'
import '../styles/glass-scrollbars.css'

const scrollAreas = [
  '.page', '.subtask-area', '.group-card-body',
  '.quadrant-list-view', '.quadrant-group-members',
  '.week-grid', '.day-scroll', '.preset-list', '.planner-page',
  '.review-page', '.review-records', '.gs-dialog-body', '.settle-body',
  '.settings-scroll', '.animated-menu-items', '.dawn-donut-legend'
].join(', ')

const options: PartialOptions = {
  scrollbars: {
    theme: 'os-theme-glass',
    autoHide: 'leave',
    autoHideSuspend: true
  }
}

export function startGlassScrollbars(): void {
  const instances = new Map<HTMLElement, OverlayScrollbars>()
  const pending = new Set<HTMLElement>()
  let scheduledFrame = 0

  function attach(element: HTMLElement): void {
    if (instances.has(element) || !element.isConnected || element.closest('.quadrant-view-snapshot')) return
    const { overflowX, overflowY } = getComputedStyle(element)
    if (![overflowX, overflowY].some((value) => value === 'auto' || value === 'scroll')) return

    // Existing refs, scroll events, snap points and pointer coordinates use this element.
    const instance = OverlayScrollbars({ target: element, elements: { viewport: element } }, options)
    if (OverlayScrollbars.valid(instance)) instances.set(element, instance)
  }

  function scan(root: HTMLElement): void {
    if (root.matches(scrollAreas)) attach(root)
    root.querySelectorAll<HTMLElement>(scrollAreas).forEach(attach)
  }

  function flush(): void {
    scheduledFrame = 0
    for (const [element, instance] of instances) {
      if (element.isConnected) continue
      instance.destroy()
      instances.delete(element)
    }
    if (!pending.size) return
    const roots = Array.from(pending)
    pending.clear()
    for (const root of roots) {
      if (root.isConnected) scan(root)
    }
  }

  function scheduleFlush(): void {
    if (scheduledFrame) return
    // Batch DOM mutations onto the next animation frame so mounting dialogs never
    // triggers a synchronous getComputedStyle + OverlayScrollbars layout stall on frame 1.
    scheduledFrame = requestAnimationFrame(flush)
  }

  // Dialogs render into body portals and page switches replace their scroll areas.
  const observer = new MutationObserver((mutations) => {
    let dirty = false
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node instanceof HTMLElement && !node.classList.contains('os-scrollbar')) {
          pending.add(node)
          dirty = true
        }
      }
      if (mutation.removedNodes.length > 0) dirty = true
    }
    if (dirty) scheduleFlush()
  })

  scan(document.body)
  observer.observe(document.body, { childList: true, subtree: true })
  import.meta.hot?.dispose(() => {
    if (scheduledFrame) cancelAnimationFrame(scheduledFrame)
    observer.disconnect()
    pending.clear()
    for (const instance of instances.values()) instance.destroy()
    instances.clear()
  })
}
