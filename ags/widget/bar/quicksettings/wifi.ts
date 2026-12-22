import AstalNetwork from "gi://AstalNetwork?version=0.1"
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

export const connect = (ap: AP, password: string | null) =>
  ap.activate(password).catch((e: unknown) => console.error(`wifi: ${e}`))

export const openNetworkSettings = () => run(["sh", "-c", "setsid nm-connection-editor >/dev/null 2>&1 &"])
