import type { Accessor } from "ags"
import { createState } from "ags"
import type { MenuHost, Title } from "../menu/types"

// STUB: brief D replaces this file (docs/menubar/D-status.md)
export const trayTitles = (_host: MenuHost): Accessor<Title[]> => createState<Title[]>([])[0]
