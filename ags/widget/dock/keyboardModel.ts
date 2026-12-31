import type { Position } from "./types.ts"
import { clamp } from "../../service/values.ts"

// Pure decisions of the dock's keyboard mode (keyboard.ts).

export type KeyCommand = "prev" | "next" | "first" | "last" | "open" | "menu" | "leave"

const ALONG = { bottom: ["Left", "Right"], left: ["Up", "Down"], right: ["Up", "Down"] } as const
const AWAY = { bottom: "Up", left: "Right", right: "Left" } as const

/** what a key (Gdk.keyval_name) does; null: it may be typing */
export function keyCommand(position: Position, name: string): KeyCommand | null {
  const key = name.replace(/^KP_/, "")
  const [back, on] = ALONG[position]
  if (key === back) return "prev"
  if (key === on) return "next"
  if (key === AWAY[position] || key === "Menu") return "menu"
  if (key === "Home") return "first"
  if (key === "End") return "last"
  if (key === "Return" || key === "Enter") return "open"
  if (key === "Escape") return "leave"
  return null
}

/** the row ends: a held arrow stops there */
export function move(count: number, at: number, to: "prev" | "next" | "first" | "last"): number {
  const n = to === "first" ? 0 : to === "last" ? count - 1 : at + (to === "next" ? 1 : -1)
  return clamp(n, 0, count - 1)
}

/** the selection after the items changed: the same one, else whoever took its place; null: nothing to select */
export function reselect(before: string[], after: string[], selected: string | null): string | null {
  if (!after.length) return null
  if (selected !== null && after.includes(selected)) return selected
  const at = selected === null ? 0 : Math.max(0, before.indexOf(selected))
  return after[Math.min(at, after.length - 1)]
}

export type Typed = { text: string; at: number }

/** type-to-jump: keys close together spell a name */
export function typed(was: Typed, char: string, now: number, pause: number): Typed {
  return { text: (now - was.at < pause ? was.text : "") + char.toLowerCase(), at: now }
}

/**
 * The item `text` points at, from `at`. A name that starts with it beats one with a later word that
 * does; one letter pressed again goes on to the next match.
 */
export function jump(names: string[], at: number, text: string): number {
  if (!text) return at
  const cycling = [...text].every((c) => c === text[0])
  const want = cycling ? text[0] : text
  const from = cycling ? at + 1 : at
  const order = names.map((_, i) => (from + i) % names.length)
  const lower = names.map((n) => n.toLowerCase())
  const hit =
    order.find((i) => lower[i].startsWith(want)) ??
    order.find((i) => lower[i].split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(want)))
  return hit ?? at
}

/** `dock activate <n>`: the key of the n-th app, counted from 1 */
export function nthApp(items: { kind: string; key: string }[], n: string): string | null {
  if (!/^[1-9]\d*$/.test(n)) return null
  return items.filter((i) => i.kind === "app")[Number(n) - 1]?.key ?? null
}
