// Which window really has focus. Pure: service.ts feeds it Hyprland's `activewindowv2` address.

/**
 * `focusHistory === 0` stays on the last-focused client after focus moves to an empty workspace, so
 * a click on that app would count as "already focused". The window that has focus is the one the
 * compositor says is active, and only if it is still one of the windows.
 */
export function focusedAddress(windows: readonly { address: string }[], active: string | null): string | null {
  return active && windows.some((w) => w.address === active) ? active : null
}

/** `activewindowv2>>ADDR` (or `activewindowv2>>` with nothing: an empty workspace) → "0x…" or "" */
export function activeFromEvent(args: string): string {
  const a = args.split(",")[0].trim()
  if (!a) return ""
  return a.startsWith("0x") ? a : `0x${a}`
}
