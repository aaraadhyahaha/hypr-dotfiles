// gi://DockFx is the native helper in native/dockfx (no generated @girs stubs); Effect.ts uses it.
// All geometry is device px of the output.
declare module "gi://DockFx" {
  import type Gio from "gi://Gio"
  import type GLib from "gi://GLib"

  export type FxStage = {
    /** `captured` answers, with size 0 when it failed */
    capture(serial: number, toplevel: string): void
    /** again, once the app has drawn the window at the size it was given since; answered the same way */
    recapture(serial: number, toplevel: string, width: number, height: number): void
    save_async(path: string, max: number, cancellable: null, done: (s: FxStage | null, res: Gio.AsyncResult) => void): void
    save_finish(res: Gio.AsyncResult): boolean
    /** a few empty frames, so the overlay's buffers exist before its first effect */
    rehearse(output: string, width: number, height: number): void
    open(output: string, width: number, height: number): void
    close(): void
    set_window(x: number, y: number, w: number, h: number, radius: number, alpha: number, scale: boolean, side: number): void
    set_target(x: number, y: number, w: number, h: number, radius: number): void
    set_tile(rgba: GLib.Bytes | null, width: number, height: number, x: number, y: number, w: number, h: number): void
    /** `shown` answers once it is on the screen */
    show(serial: number, t: number): void
    /** `poured` answers once the last frame is on the screen */
    pour(serial: number, from: number, to: number, ms: number): void
    hold(t: number): void
    dup_stats(): string
    connect(signal: "captured", f: (s: FxStage, serial: number, w: number, h: number) => void): number
    connect(signal: "shown" | "poured", f: (s: FxStage, serial: number) => void): number
    connect(signal: "failed", f: (s: FxStage, forGood: boolean) => void): number
  }

  const DockFx: { Stage: { new: (x1: number, y1: number, x2: number, y2: number) => FxStage } }
  export default DockFx
}
