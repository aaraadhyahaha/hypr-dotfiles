import type { Stack } from "./configModel.ts"
import { expand, trim } from "./dropModel.ts"

export const STACK_MAX = 24 // files a stack shows; the rest are one click away in Files

export type StackFile = { name: string; modified: number }

/** the files a stack shows, in its order: newest first, or by name with numbers counted as numbers */
export function pick<T extends StackFile>(files: T[], sort: Stack["sort"], max = STACK_MAX): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
  return [...files].sort(sort === "name" ? byName : (a, b) => b.modified - a.modified || byName(a, b)).slice(0, max)
}

/** the line under a stack's name */
export function countText(shown: number, total: number): string {
  if (shown < total) return `${shown} of ${total} items`
  return total === 1 ? "1 item" : `${total} items`
}

const same = (a: string, b: string, home: string) => trim(expand(a, home)) === trim(expand(b, home))

/** the stack of a folder, however its path is written (`~`, trailing slash) */
export const stackAt = (stacks: Stack[], path: string, home: string): Stack | null =>
  stacks.find((s) => same(s.path, path, home)) ?? null

export const patchStack = (stacks: Stack[], path: string, home: string, patch: Partial<Omit<Stack, "path">>): Stack[] =>
  stacks.map((s) => (same(s.path, path, home) ? { ...s, ...patch } : s))

export const removeStack = (stacks: Stack[], path: string, home: string): Stack[] =>
  stacks.filter((s) => !same(s.path, path, home))
