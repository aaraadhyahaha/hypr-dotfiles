import type { Item, Row } from "../menu/types"
import { tidy } from "../modules/trayMenuModel.ts"

// Pure: a tray app's menu, as read from its dbusmenu (trayRows.ts), into the bar's rows.

export type TrayNode =
  | { kind: "sep" }
  | { kind: "item"; label: string; action: string; enabled: boolean; checked: boolean | null } // null: not a check or radio item
  | { kind: "sub"; label: string; action: string; nodes: () => TrayNode[] }

export type TrayActs = {
  pick: (action: string) => void
  /** a submenu opened or closed: the app fills it on request */
  shown: (action: string, open: boolean) => void
}

export function trayRows(nodes: TrayNode[], acts: TrayActs): Row[] {
  return tidy(nodes).map((n): Row => {
    if (n.kind === "sep") return n
    if (n.kind === "item") return itemOf(n, acts)
    return {
      kind: "item", id: `sub ${n.action || n.label}`, text: n.label,
      sub: () => tidy(flat(n.nodes(), acts)),
      onSub: (open) => acts.shown(n.action, open),
    }
  })
}

// by its action, not its text: apps count in their labels
const itemOf = (n: Extract<TrayNode, { kind: "item" }>, acts: TrayActs): Item => ({
  kind: "item", id: n.action || n.label, text: n.label, on: n.checked ?? undefined, off: !n.enabled, act: () => acts.pick(n.action),
})

// the bar's menus are one submenu deep: what lies deeper is a group with a heading
const flat = (nodes: TrayNode[], acts: TrayActs): Row[] =>
  nodes.flatMap((n): Row[] => {
    if (n.kind === "sep") return [n]
    if (n.kind === "item") return [itemOf(n, acts)]
    return [{ kind: "sep" }, { kind: "label", text: n.label }, ...tidy(flat(n.nodes(), acts)), { kind: "sep" }]
  })
