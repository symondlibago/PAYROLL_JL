/**
 * Stop number inputs from changing value by accident.
 *
 * `<input type="number">` has two behaviours that are fine on a signup form
 * and dangerous on a payroll form:
 *
 *   - Scrolling the mouse wheel over a FOCUSED one steps its value. Somebody
 *     fills in a daily rate, scrolls down to the next section, and the rate
 *     silently changes on the way past. Nothing on screen says it happened.
 *   - Up and down arrow keys step it too, for the same reason.
 *
 * Every figure on these forms feeds a payslip, so a value that can change
 * without anybody typing is a correctness problem rather than a UI annoyance.
 * The spinner buttons are already hidden in CSS; this covers the two routes
 * that CSS cannot reach.
 *
 * Applied once globally rather than per field: there are around forty numeric
 * inputs across the payroll and employee forms, and one missed `onWheel` prop
 * on a new field would quietly reintroduce the bug.
 */

/** True for an element the browser will step on wheel or arrow keys. */
function isSteppable(element) {
  return element instanceof HTMLInputElement && element.type === 'number'
}

/**
 * Wire the guards onto the document.
 *
 * @returns {() => void} Removes them again.
 */
export function guardNumberInputs() {
  /**
   * A wheel tick over the focused number input.
   *
   * preventDefault stops the value stepping, and the blur that follows means
   * the NEXT tick scrolls the page as normal. Blurring alone is not enough —
   * the browser has already queued the step for this event, so the first tick
   * would still change the figure. preventDefault alone is not enough either:
   * the field would keep swallowing scroll for as long as it held focus,
   * which in a tall modal reads as the page being frozen.
   *
   * The cost is one wheel tick of scrolling, once, and only while a numeric
   * field actually has focus.
   */
  const onWheel = (event) => {
    const focused = document.activeElement

    if (isSteppable(focused) && focused === event.target) {
      event.preventDefault()
      focused.blur()
    }
  }

  const onKeyDown = (event) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return

    if (isSteppable(event.target)) {
      // Nobody arrows up to 1,500. If the figure is meant to change, it gets
      // typed.
      event.preventDefault()
    }
  }

  // passive: false, because a passive listener is not allowed to call
  // preventDefault and the browser would ignore it.
  document.addEventListener('wheel', onWheel, { passive: false })
  document.addEventListener('keydown', onKeyDown)

  return () => {
    document.removeEventListener('wheel', onWheel, { passive: false })
    document.removeEventListener('keydown', onKeyDown)
  }
}
