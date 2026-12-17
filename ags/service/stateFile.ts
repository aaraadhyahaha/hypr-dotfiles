import GLib from "gi://GLib"
import Gio from "gi://Gio"

// Small text files the shell reads and keeps: its saved state, plus /proc and /sys readings.

const SAVE_MS = 300

/** a file's text; null when it can't be read */
export function readText(path: string): string | null {
  try {
    const [ok, bytes] = GLib.file_get_contents(path)
    return ok ? new TextDecoder().decode(bytes) : null
  } catch {
    return null
  }
}

/** atomic, and creates the folder; a failure is logged under `owner` and returns false */
export function saveText(path: string, text: string, owner: string): boolean {
  try {
    GLib.mkdir_with_parents(GLib.path_get_dirname(path), 0o755)
    GLib.file_set_contents(path, new TextEncoder().encode(text))
    return true
  } catch (e) {
    console.error(`${owner}: save failed`, e)
    return false
  }
}

/** move an unreadable file to `<path>.bak`, so it can be inspected */
export function backUp(path: string, owner: string) {
  try {
    Gio.File.new_for_path(path).move(Gio.File.new_for_path(`${path}.bak`), Gio.FileCopyFlags.OVERWRITE, null, null)
  } catch (e) {
    console.error(`${owner}: backup failed`, e)
  }
}

/** `write`, held back until calls have paused */
export function debounced(write: () => void): () => void {
  let pending = 0
  return () => {
    if (pending) GLib.source_remove(pending)
    pending = GLib.timeout_add(GLib.PRIORITY_LOW, SAVE_MS, () => {
      pending = 0
      write()
      return GLib.SOURCE_REMOVE
    })
  }
}
