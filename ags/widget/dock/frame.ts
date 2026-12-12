import type Gdk from "gi://Gdk"
import type { Position, Rect } from "./types.ts"

// What the strip paints. The controller (later Dock.tsx's builder) computes it; snapshot only draws it.

export type DrawIcon = {
  key: string
  rect: Rect
  rest: Gdk.Texture | null // exact size, drawn at scale 1
  hi: Gdk.Texture | null // magnified size, drawn (filtered) while scaled
  scale: number
  presence: number // 0..1: appearing or leaving
  opacity: number // includes presence
  dots: { n: number; here: boolean; urgent: boolean }
  badge: string | null
  progress: number | null // 0..1
}

export type DockFrame = {
  position: Position
  body: Rect
  radius: number
  pad: number // body padding: the dots sit centred in it
  icons: DrawIcon[]
  separators: Rect[]
  label: { text: string; anchor: Rect } | null
}
