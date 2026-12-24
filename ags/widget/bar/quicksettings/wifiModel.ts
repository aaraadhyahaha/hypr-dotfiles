// The network being joined, as the menus and Settings show it. Pure.

/** `fresh`: it had no saved profile, so a failure leaves nothing behind and asks for the password again */
export type Attempt = { ssid: string; fresh: boolean; failed: false | "password" | "other" }

// NM_DEVICE_STATE_REASON_*: no secrets, supplicant disconnected. What a wrong password ends in
const PASSWORD = new Set([7, 8])

/** after the device changed its state. `null`: joined, or nothing under way */
export function after(a: Attempt | null, state: "activated" | "failed" | "other", reason: number, active: string | null): Attempt | null {
  if (!a) return null
  if (state === "activated" && (active === a.ssid || (!active && !a.failed))) return null
  if (state === "failed" && !a.failed) return { ...a, failed: PASSWORD.has(reason) ? "password" : "other" }
  return a
}

/** the line under its name; null: nothing to say about this network */
export function attemptText(a: Attempt | null, ssid: string): string | null {
  if (a?.ssid !== ssid) return null
  if (!a.failed) return "Connecting…"
  return a.failed === "password" ? "Couldn't connect. Check the password" : "Couldn't connect. Try again"
}
