import type { Accessor } from "ags"
import { createState } from "ags"
import type { MenuHost, Title } from "../menu/types"

// The right side after the workspace pips, in order (docs/menubar/CONTRACT.md)
import { activeTitles, cornerTitles } from "./corner"
import { trayTitles } from "./tray"
import { statusTitles } from "./system"

export function rightTitles(host: MenuHost): Accessor<Title[]> {
  const tray = trayTitles(host)
  const first = activeTitles(host)
  const status = statusTitles(host)
  const rest = [...status, ...cornerTitles(host, status)]
  const all = () => [...first, ...tray.get(), ...rest]
  const [titles, setTitles] = createState(all())
  tray.subscribe(() => setTitles(all()))
  return titles
}
