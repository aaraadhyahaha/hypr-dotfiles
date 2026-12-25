// Which windows are asking for attention. Pure: service.ts feeds it Hyprland's raw events.

/** `urgent>>ADDR`: a window that is already the active one is not asking for anything */
export function markUrgent(urgent: ReadonlySet<string>, address: string, active: string | null): Set<string> {
  const next = new Set(urgent)
  if (address !== active) next.add(address)
  return next
}

/** how long after the user opened something an app's request still answers it (ms) */
export const ANSWER_WITHIN = 3000

/** does this `urgent` answer what the user just opened? Then its window comes forward */
export function answersOpening(address: string, active: string | null, sinceOpened: number): boolean {
  return address !== active && sinceOpened >= 0 && sinceOpened <= ANSWER_WITHIN
}

/** the window became the active one: it is no longer urgent */
export function markActive(urgent: ReadonlySet<string>, address: string): Set<string> {
  if (!urgent.has(address)) return urgent as Set<string>
  const next = new Set(urgent)
  next.delete(address)
  return next
}

/** windows that closed can't be urgent */
export function keepLive(urgent: ReadonlySet<string>, live: ReadonlySet<string>): Set<string> {
  return new Set([...urgent].filter((a) => live.has(a)))
}
