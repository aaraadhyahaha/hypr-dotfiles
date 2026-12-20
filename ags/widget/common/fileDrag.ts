import { Gtk, Gdk } from "ags/gtk4"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { uriList } from "../launcher/filesModel"
import { fileIcon } from "../launcher/preview"
import { APP_DRAG_PREFIX, APP_MIME } from "../dock/dropModel.ts"

// Drag a file row into any window, like a file manager drag. COPY only: a drop must never move the file.
// The drag icon is a static themed-icon paintable on a Wayland drag-icon surface that the compositor
// moves, so AGS does no per-frame work during the drag.

const ICON_SIZE = 48

export type FileDragHandlers = {
  begin: () => void
  end: (dropped: boolean) => void
}

const bytes = (s: string) => new GLib.Bytes(new TextEncoder().encode(s))

// what a row holds when the drag starts; a row can be reused for another item (launcher rows)
export type Dragged = { path: string } | { app: string; iconName?: string | null } | null

const contentOf = (d: NonNullable<Dragged>) =>
  "path" in d
    ? Gdk.ContentProvider.new_union([
        Gdk.ContentProvider.new_for_bytes("text/uri-list", bytes(uriList([Gio.File.new_for_path(d.path).get_uri()]))),
        Gdk.ContentProvider.new_for_bytes("text/plain;charset=utf-8", bytes(d.path)),
      ])
    : // `ags-app:<desktop id>` under its own mime type (not text/plain), so a terminal or a text field
      // has nothing to take; the dock reads it by hand and pins the app
      Gdk.ContentProvider.new_for_bytes(APP_MIME, bytes(`${APP_DRAG_PREFIX}${d.app}`))

/** Drag what `what()` says the row holds: a file into any window, or an app onto the dock. COPY only. */
export function attachDrag(row: Gtk.Widget, what: () => Dragged, h: FileDragHandlers) {
  const source = new Gtk.DragSource({ actions: Gdk.DragAction.COPY })
  let cancelled = false
  let dragged: Dragged = null

  source.connect("prepare", () => {
    dragged = what()
    return dragged && contentOf(dragged)
  })

  source.connect("drag-begin", () => {
    if (!dragged) return
    cancelled = false
    const theme = Gtk.IconTheme.get_for_display(row.get_display())
    const size = [ICON_SIZE, row.get_scale_factor(), row.get_direction(), 0] as const
    const paintable = "path" in dragged
      ? theme.lookup_by_gicon(fileIcon(dragged.path), ...size)
      : theme.lookup_icon(dragged.iconName ?? "application-x-executable", null, ...size)
    source.set_icon(paintable, ICON_SIZE / 2, ICON_SIZE / 2)
    h.begin()
  })

  source.connect("drag-cancel", () => {
    cancelled = true
    return false
  })

  source.connect("drag-end", () => h.end(!cancelled))

  row.add_controller(source)
  return source
}

export const attachFileDrag = (row: Gtk.Widget, path: string, h: FileDragHandlers) => attachDrag(row, () => ({ path }), h)
