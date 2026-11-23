import { useCallback, useEffect, useState } from 'react'

/**
 * Position a dropdown panel against its trigger, in fixed coordinates.
 *
 * Two problems this solves, both visible on the export dialog:
 *
 *  - A panel positioned `absolute` inside a modal is clipped by the modal's
 *    bounds, so a tall calendar opening near the bottom gets cut in half.
 *    Fixed positioning takes it out of that box entirely.
 *  - A panel that always opens downward runs off the bottom of short viewports.
 *    This flips it above the trigger when there is more room up there.
 *
 * The panel is re-placed on scroll and resize while it is open, so it stays
 * attached to its trigger.
 *
 * @param {object}  options
 * @param {boolean} options.isOpen
 * @param {React.RefObject<HTMLElement>} options.triggerRef
 * @param {number}  options.panelHeight  Approximate height, for the flip decision.
 * @param {number|null} options.panelWidth  Fixed width, or null to match the trigger.
 * @param {'left'|'right'} options.align
 */
export function useAnchoredPanel({
  isOpen,
  triggerRef,
  panelHeight = 320,
  panelWidth = null,
  align = 'left',
}) {
  const [style, setStyle] = useState(null)

  const place = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return

    const rect = trigger.getBoundingClientRect()
    const margin = 8

    const width = panelWidth ?? rect.width
    const spaceBelow = window.innerHeight - rect.bottom
    const spaceAbove = rect.top

    // Flip up only when below genuinely cannot fit it and above can do better.
    const openUpward = spaceBelow < panelHeight + margin && spaceAbove > spaceBelow

    const rawLeft = align === 'right' ? rect.right - width : rect.left
    const left = Math.max(margin, Math.min(rawLeft, window.innerWidth - width - margin))

    // Never taller than the space available on the side it opened to.
    const available = (openUpward ? spaceAbove : spaceBelow) - margin * 2

    setStyle({
      position: 'fixed',
      left,
      width,
      maxHeight: Math.max(180, Math.min(panelHeight, available)),
      ...(openUpward
        ? { bottom: window.innerHeight - rect.top + 4 }
        : { top: rect.bottom + 4 }),
    })
  }, [triggerRef, panelHeight, panelWidth, align])

  useEffect(() => {
    if (!isOpen) {
      setStyle(null)
      return
    }

    place()

    // `true` for capture, so scrolling inside a modal body is picked up too.
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)

    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [isOpen, place])

  return style
}
