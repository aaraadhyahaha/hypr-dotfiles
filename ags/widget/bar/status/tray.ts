import { type Accessor, createBinding } from "ags"
import type { Gtk } from "ags/gtk4"
import AstalTray from "gi://AstalTray?version=0.1"
import type { MenuHost, Title } from "../menu/types"
import TrayIcon from "./TrayIcon"
import { trayMenu } from "./trayRows"

// Tray apps on the bar (bar.tray): a press opens the app's menu, or activates an app that has none.

const HIDDEN = /nm-applet|network|blueman/i // the bar has its own (the list in modules/Tray.tsx)

export function trayTitles(host: MenuHost): Accessor<Title[]> {
  // the strip keeps a title's widget for as long as it is the same object
  const made = new Map<AstalTray.TrayItem, Title>()

  function make(item: AstalTray.TrayItem): Title {
    // the bus address: apps don't always give themselves an id of their own
    const id = `tray:${item.itemId}`
    const menu = trayMenu(item, () => host.openId.peek() === id && host.close())
    return {
      id,
      look: "status",
      align: "right",
      content: () => TrayIcon({ item }) as Gtk.Widget,
      // asked on each press: some apps bring their menu a while after their icon
      get opens() {
        return item.menuModel ? menu : undefined
      },
      press: () => item.activate(0, 0),
      tooltip: createBinding(item, "tooltipMarkup").as(() => item.tooltipText ?? ""),
    }
  }

  return createBinding(AstalTray.get_default(), "items").as((items) => {
    const shown = items.filter((i) => !HIDDEN.test(`${i.id} ${i.title}`))
    for (const i of made.keys()) if (!shown.includes(i)) made.delete(i)
    for (const i of shown) if (!made.has(i)) made.set(i, make(i))
    // in the order they came: AstalTray's own changes as apps come and go
    return [...made.values()]
  })
}
