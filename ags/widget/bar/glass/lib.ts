import GLib from "gi://GLib"
import { Gtk } from "ags/gtk4"
import { GLASS } from "./config"

// The native helper (native/glass), imported guarded: without it every glass surface falls
// back to the regular CSS material. Shared by the bar (glass.ts) and GlassSurface.

export type GlassArea = Gtk.Widget & {
  renderCount: number
  hasBackdrop: boolean
  surfaceScale: number
  get_error(): GLib.Error | null
  load_backdrop(path: string): boolean
  clear_backdrop(): void
  measure_luminance(x: number, y: number, w: number, h: number): number
  measure_quantile(x: number, y: number, w: number, h: number, q: number): number
  measure_detail(x: number, y: number, w: number, h: number): number
  set_shape_extra(i: number, frost: number, energy: number): void
  set_highlight_count(n: number): void
  set_highlight(i: number, x: number, y: number, w: number, h: number, radius: number, alpha: number, lens: number, energy: number, r: number, g: number, b: number): void
  set_accent_color(r: number, g: number, b: number): void
  gpuUs: number
  set_origin(x: number, y: number): void
  set_shape_count(n: number): void
  set_shape(i: number, x: number, y: number, w: number, h: number, radius: number, press: number, lens: number, tint: number, dim: number): void
  set_param(name: string, value: number): boolean
  set_glow(i: number, glow: number, x: number, y: number): void
  set_tint_color(r: number, g: number, b: number): void
}
export type GlassLib = { Area: new (props: Partial<Gtk.Widget.ConstructorProps> & { debug?: boolean }) => GlassArea }

// GLASS.enabled off: gi://Glass is never loaded, so no Glass.Area, GL context or wallprep
export let lib: GlassLib | null = null
if (GLASS.enabled) {
  try {
    lib = (await import("gi://Glass")).default as unknown as GlassLib
  } catch (e) {
    console.warn(`glass: gi://Glass unavailable, glass surfaces use the regular material (${e})`)
  }
}
export const glassAvailable = () => lib !== null
