import type { Gdk } from "ags/gtk4"
import { createState } from "ags"
import type { MenuHost } from "./types"

// STUB: brief A replaces this file (docs/menubar/A-engine.md)
export function createMenuHost(_monitor: Gdk.Monitor): MenuHost {
  const [openId] = createState<string | null>(null)
  return { attach() {}, setTitles() {}, open() {}, toggle() {}, close() {}, openId }
}
