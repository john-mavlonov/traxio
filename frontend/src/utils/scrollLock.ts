let lockCount = 0
let savedOverflow = ''

/**
 * Reference-counted body scroll lock so stacked modals / bottom sheets
 * never accidentally unlock background scrolling while another overlay is open.
 */
export function lockBodyScroll(): () => void {
  if (typeof document === 'undefined') return () => {}
  if (lockCount === 0) {
    savedOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  lockCount += 1
  let released = false
  return () => {
    if (released) return
    released = true
    lockCount = Math.max(0, lockCount - 1)
    if (lockCount === 0) {
      document.body.style.overflow = savedOverflow
    }
  }
}

/**
 * Returns true on desktop/mouse devices, false on touch-primary phones/tablets.
 * Used to avoid triggering unwanted mobile keyboards via autoFocus.
 */
export function isFinePointer(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true
  return window.matchMedia('(pointer: fine)').matches
}
