// The time left on the running timer, as the Desk's corner label. Pure, so it can be unit tested.

export type Pomo = { running: boolean; remaining: number; phase: "focus" | "short" | "long" }

type Status = { state: string; ends_at: number | null }

function parse(text: string | null): Status | null {
  if (!text) return null
  try {
    const s = JSON.parse(text)
    return typeof s?.ends_at === "number" ? s : null
  } catch {
    return null
  }
}

/**
 * "27 min", "break 5 min", or "+4 min" in Continuum's overtime; "" when nothing runs.
 * `continuum` is the text of its state.json. With both timers running, the one that ends first.
 */
export function deskTime(continuum: string | null, pomo: Pomo, now: number): string {
  const c = parse(continuum)
  const running: { end: number; rest: boolean }[] = []
  // an end in the past is a file left behind, not a running block
  if (c && (c.state === "focus" || c.state === "break") && c.ends_at! > now)
    running.push({ end: c.ends_at!, rest: c.state === "break" })
  if (pomo.running) running.push({ end: now + pomo.remaining * 1000, rest: pomo.phase !== "focus" })
  if (running.length) {
    const next = running.sort((a, b) => a.end - b.end)[0]
    return `${next.rest ? "break " : ""}${Math.max(1, Math.ceil((next.end - now) / 60000))} min`
  }
  return c?.state === "overtime" ? `+${Math.max(0, Math.floor((now - c.ends_at!) / 60000))} min` : ""
}
