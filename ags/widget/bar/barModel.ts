// Pure geometry of the glass bar's three slots (BarLayout). The clock is centred on the bar and
// never moves; the sides get whatever is left and ellipsize past it.

export type Span = { x: number; w: number }
export type BarSlots = { start: Span; centre: Span; end: Span }

// The centre's width is its natural width rounded up so that (width - w) % 4 === 0: its x,
// (width - w) / 2, then stays even, whole physical pixels at scale 1.5. The start slot is
// [margin, x), the end slot (x + w, width - margin].
export function barSlots(width: number, centreNatural: number, margin: number): BarSlots {
  const nat = Math.max(0, Math.ceil(centreNatural))
  let w = nat + ((((width - nat) % 4) + 4) % 4)
  if (w > width) w = Math.max(0, width - (((width % 4) + 4) % 4))
  const x = (width - w) / 2
  return {
    start: { x: margin, w: Math.max(0, x - margin) },
    centre: { x, w },
    end: { x: x + w, w: Math.max(0, width - margin - (x + w)) },
  }
}

// The focused window's label: "app — title", or only the app when `short`. Apps that end their
// title with their own name ("Page — Mozilla Firefox") would say it twice: that part goes.
export function windowLabel(app: string | null, title: string | null, short: boolean): string {
  const name = app ?? ""
  if (short && name) return name
  const parts = (title ?? "").split(/( [—–-] )/)
  if (name && parts[parts.length - 1].toLowerCase().includes(name.toLowerCase())) parts.splice(-2)
  return [name, parts.join("")].filter(Boolean).join(" — ")
}
