import type { Accessor } from "ags"
import { createState } from "ags"
import type { MenuHost, Title } from "../menu/types"

// STUB: brief C replaces this file (docs/menubar/C-app-menus.md)
/** the left side: logo, app name, its menus, Window. Changes with the focused window, never while a menu is open */
export function leftTitles(_host: MenuHost): Accessor<Title[]> {
  return createState<Title[]>([])[0]
}
