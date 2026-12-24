import { createState } from "ags"
import { timeout, type Timer } from "ags/time"
import { execAsync } from "ags/process"
import AstalNetwork from "gi://AstalNetwork?version=0.1"
import { after, type Attempt } from "./wifiModel"
import { run } from "./cc"

// Wi-Fi helpers shared by the Control Center panel and the Settings page

export type AP = AstalNetwork.AccessPoint
// NM 802.11 AP security flags (NM_802_11_AP_SEC_KEY_MGMT_*)
const Sec = { KEY_MGMT_802_1X: 0x200, KEY_MGMT_SAE: 0x400 }

// the network_wifi_* glyphs keep the full fan outline, as the mock does
export const signal = (s: number) =>
  s > 75 ? "wifi" : s > 50 ? "network_wifi_3_bar" : s > 25 ? "network_wifi_2_bar" : "network_wifi_1_bar"

export function security(ap: AP) {
  const rsn = ap.rsnFlags
  if (rsn & Sec.KEY_MGMT_SAE) return "WPA3"
  if (rsn & Sec.KEY_MGMT_802_1X || ap.wpaFlags & Sec.KEY_MGMT_802_1X) return "Enterprise"
  if (rsn) return "WPA2"
  if (ap.wpaFlags) return "WPA"
  return ""
}

// one row per SSID (strongest radio), connected first, then by signal
export function networks(aps: AP[], active: AP | null) {
  const best = new Map<string, AP>()
  for (const ap of aps) {
    if (!ap.ssid) continue
    const seen = best.get(ap.ssid)
    if (!seen || ap.strength > seen.strength) best.set(ap.ssid, ap)
  }
  if (active?.ssid) best.set(active.ssid, active)
  return [...best.values()].sort(
    (a, b) => Number(b.ssid === active?.ssid) - Number(a.ssid === active?.ssid) || b.strength - a.strength,
  )
}

export const saved = (ap: AP) => ap.get_connections().length > 0

export function subline(ap: AP, on: boolean) {
  if (on) return ["Connected", security(ap)].filter(Boolean).join(" · ")
  if (saved(ap)) return "Saved"
  return ap.requiresPassword ? "Secured" : "Open"
}

/** the network being joined, or the one that just failed */
export const [attempt, setAttempt] = createState<Attempt | null>(null)

const GIVE_UP = 45_000 // ms: NetworkManager's own limits are shorter, this is for when it says nothing
let giveUp: Timer | null = null
let tell = false // the failure is told in a notification: it was asked for from a menu, which has closed
let watching = false

// A failed first try leaves a profile with the wrong password, and the next click would use that
async function forget(ssid: string) {
  const ap = AstalNetwork.get_default().wifi?.accessPoints.find((p) => p.ssid === ssid)
  await Promise.all((ap?.get_connections() ?? []).map((c) => new Promise<void>((done) =>
    c.delete_async(null, (_: unknown, res: any) => {
      try {
        c.delete_finish(res)
      } catch (e) {
        console.error(`wifi: ${e}`)
      }
      done()
    }),
  )))
}

async function settle(next: Attempt | null) {
  const was = attempt.get()
  if (next === was) return
  giveUp?.cancel()
  if (next?.failed) {
    if (next.fresh) await forget(next.ssid)
    if (attempt.get() !== was) return // another network was picked meanwhile
    if (tell) execAsync(["notify-send", "-a", "Wi-Fi", `Couldn't connect to ${next.ssid}`]).catch(console.error)
  }
  setAttempt(next)
}

function watch(wifi: AstalNetwork.Wifi) {
  if (watching) return
  watching = true
  const { ACTIVATED, FAILED } = AstalNetwork.DeviceState
  wifi.connect("state-changed", (_, now, _old, reason) =>
    settle(after(attempt.get(), now === ACTIVATED ? "activated" : now === FAILED ? "failed" : "other", reason, wifi.activeAccessPoint?.ssid ?? null)),
  )
}

/** `fromMenu`: nothing stays on screen to show a failure, so a notification does */
export function connect(ap: AP, password: string | null, fromMenu = false) {
  const wifi = AstalNetwork.get_default().wifi
  if (!wifi) return
  watch(wifi)
  const mine: Attempt = { ssid: ap.ssid!, fresh: !saved(ap), failed: false }
  const fail = () => attempt.get() === mine && settle({ ...mine, failed: "other" })
  tell = fromMenu
  setAttempt(mine)
  giveUp?.cancel()
  giveUp = timeout(GIVE_UP, fail)
  ap.activate(password).catch((e: unknown) => {
    console.error(`wifi: ${e}`)
    fail()
  })
}

export const openNetworkSettings = () => run(["sh", "-c", "setsid nm-connection-editor >/dev/null 2>&1 &"])
