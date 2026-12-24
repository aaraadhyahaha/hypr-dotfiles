// Preferences set in the Settings app that belong to no widget of their own. Every field is one plain
// value, and hypr/conf/prefs.lua reads some of them by name: keep the file flat.

export type Prefs = {
  toastSeconds: number // how long a toast stays
  nightK: number // Night Light's warmth
  scale: number // the built-in display
  pointerSpeed: number // libinput sensitivity, -1..1
  naturalScroll: boolean
  dimAfter: number // idle timers in seconds; 0 = never
  lockAfter: number
  sleepAfter: number
  sounds: boolean // Tacet's own (svc.sound); the lock screen reads it too
  // what the menu bar shows
  barSound: boolean
  barBluetooth: boolean
  barBatteryPercent: boolean
  barCpu: boolean
  barMemory: boolean
  barDate: boolean
}

export const DEFAULTS: Prefs = {
  toastSeconds: 5,
  nightK: 4000,
  scale: 1.5,
  pointerSpeed: 0.35,
  naturalScroll: true,
  dimAfter: 150,
  lockAfter: 300,
  sleepAfter: 600,
  sounds: true,
  barSound: true,
  barBluetooth: true,
  barBatteryPercent: true,
  barCpu: false,
  barMemory: false,
  barDate: true,
}

export const SCALES = [1, 1.2, 1.25, 1.5]
export const NIGHT_MIN = 2500
export const NIGHT_MAX = 6000

const num = (v: unknown, lo: number, hi: number, or: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or
const bool = (v: unknown, or: boolean) => (typeof v === "boolean" ? v : or)

export function normalize(raw: unknown): Prefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const d = DEFAULTS
  return {
    toastSeconds: num(r.toastSeconds, 1, 60, d.toastSeconds),
    nightK: num(r.nightK, NIGHT_MIN, NIGHT_MAX, d.nightK),
    scale: SCALES.includes(r.scale as number) ? (r.scale as number) : d.scale,
    pointerSpeed: num(r.pointerSpeed, -1, 1, d.pointerSpeed),
    naturalScroll: bool(r.naturalScroll, d.naturalScroll),
    dimAfter: num(r.dimAfter, 0, 86400, d.dimAfter),
    lockAfter: num(r.lockAfter, 0, 86400, d.lockAfter),
    sleepAfter: num(r.sleepAfter, 0, 86400, d.sleepAfter),
    sounds: bool(r.sounds, d.sounds),
    barSound: bool(r.barSound, d.barSound),
    barBluetooth: bool(r.barBluetooth, d.barBluetooth),
    barBatteryPercent: bool(r.barBatteryPercent, d.barBatteryPercent),
    barCpu: bool(r.barCpu, d.barCpu),
    barMemory: bool(r.barMemory, d.barMemory),
    barDate: bool(r.barDate, d.barDate),
  }
}

export function parse(text: string | null): Prefs {
  try {
    return normalize(text === null ? {} : JSON.parse(text))
  } catch {
    return normalize({})
  }
}
