import { createState } from "ags"

// Focus mode (Super+F): only the windows stay. The bar, the dock and the desktop widgets leave the
// screen on every workspace, and notifications wait until it ends. Not saved: a new shell starts with everything shown.

export const [focusMode, setFocusMode] = createState(false)
export const toggleFocusMode = () => setFocusMode(!focusMode.get())
