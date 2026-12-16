import type Gdk from "gi://Gdk"
import type { Position, Rect } from "./types.ts"

// What the strip paints. The controller (later Dock.tsx's builder) computes it; snapshot only draws it.

export type DrawIcon = {
  key: string
  rect: Rect
  exact: Gdk.Texture | null // `rect` is on whole physical px and this has exactly its size: drawn unfiltered
  rest: Gdk.Texture | null // resting size, stands in at scale 1
  hi: Gdk.Texture | null // magnified size, drawn (filtered) while scaled
  thumb: Gdk.Texture | null // a minimized window: its picture, with the textures above in its corner
  thumbRest: Gdk.Texture | null // the picture at its exact resting size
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
  highlight: Rect | null // a drag from outside is over this icon: a square behind it
  label: { text: string; anchor: Rect } | null
}
