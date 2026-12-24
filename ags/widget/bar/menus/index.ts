import { createState, type Accessor } from "ags"
import { execAsync } from "ags/process"
import { Gtk } from "ags/gtk4"
import { closeWindow, hideApp, items } from "../../dock/service.ts"
import { config } from "../../dock/store.ts"
import { MARK } from "../../common/mark.ts"
import type { Menu, MenuHost, Row, Title } from "../menu/types"
import { clip, type AppMenus, type Entry } from "./appMenuModel.ts"
import { logoMenu } from "./logoMenu.ts"
import { follow, sendKey, target } from "./target.ts"
import { windowMenu, windowsOf } from "./windowMenu.ts"

// The left side of the menu bar (bar.menus): logo, the app in focus, its menus, Window.
// What each app has is in appMenuModel.ts; which window they act on is target.ts.


const label = (text: string, cls: string[] = []) => () => new Gtk.Label({ label: text, cssClasses: cls })

const toRows = (entries: Entry[], address: string): Row[] =>
  entries.map((e): Row => {
    if (!e) return { kind: "sep" }
    const { icon, text, key, run } = e
    const act = key ? () => sendKey(address, key) : run && (() => void execAsync(run).catch(console.error))
    return { kind: "item", icon: icon || undefined, text, key, off: !act, act }
  })

const menuOf = (entries: Entry[]): Menu => ({ kind: "menu", rows: () => toRows(entries, target.peek()?.address ?? "") })

function hide(address: string) {
  const app = items.peek().find((i) => i.kind === "app" && i.app.windows.some((w) => w.address === address))
  if (app) hideApp(app.key).catch(console.error)
}

const ownMenu = (app: AppMenus): Menu => ({
  kind: "menu",
  rows: () => {
    const address = target.peek()?.address ?? "", { quit, name } = app
    return [
      ...toRows(app.own, address),
      { kind: "sep" },
      { kind: "item", icon: "visibility_off", text: `Hide ${clip(name)}`, key: "W S H", off: !config.peek().enabled, act: () => hide(address) },
      { kind: "sep" },
      {
        kind: "item", icon: "disabled_by_default", text: `Quit ${clip(name)}`, key: quit,
        act: () => (quit ? sendKey(address, quit) : windowsOf(app.id).forEach((w) => closeWindow(w.address))),
      },
    ]
  },
})

/** the left side: logo, app name, its menus, Window. Changes with the focused window, never while a menu is open */
export function leftTitles(host: MenuHost): Accessor<Title[]> {
  const logo: Title = { id: "logo", look: "logo", content: label(MARK, ["glyph"]), opens: logoMenu }
  const win: Title = { id: "window", content: label("Window"), opens: windowMenu }
  const none = [logo]
  // the same list for the same app, so the strip has nothing to do between two of its windows
  const made = new Map<string, Title[]>()
  const titles = () => {
    const app = target.peek()?.app
    if (!app) return none
    const key = `${app.id} ${app.name}`
    let list = made.get(key)
    if (!list) {
      list = [
        logo,
        { id: "app", look: "app", content: label(clip(app.name)), opens: ownMenu(app) },
        ...app.menus.map(([name, entries]): Title => ({ id: `menu:${name}`, content: label(name), opens: menuOf(entries) })),
        win,
      ]
      made.set(key, list)
    }
    return list
  }
  follow(host)
  const [left, setLeft] = createState(titles())
  target.subscribe(() => setLeft(titles()))
  return left
}
