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
  badgeAlpha: number // the badge's own fade, on top of `opacity`
  progress: number | null // 0..1
  progressAlpha: number
  audio: "playing" | "muted" | null // the speaker disc on the top left
  audioAlpha: number
  lid: { can: Gdk.Texture; lid: Gdk.Texture; open: number } | null // the Trash with its lid tipped (open 0..1), instead of the textures above
}

export type DockFrame = {
  position: Position
  body: Rect
  radius: number
  pad: number // body padding: the dots sit centred in it
  size: number // an icon's resting size; badges and progress are measured from it
  icons: DrawIcon[]
  plate: { rect: Rect; radius: number } | null // behind the keyboard's selection when nothing magnifies
  separators: Rect[]
  label: { text: string; anchor: Rect; opacity: number } | null
}
