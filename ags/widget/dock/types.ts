// Shared dock types. Types only: always `import type`, so node --test can strip the import.

export type Position = "bottom" | "left" | "right"
export type Mode = "always" | "dodge" | "autohide"
export type Rect = { x: number; y: number; w: number; h: number }

/** one Hyprland window, as the dock sees it */
export type Win = {
  address: string
  appKey: string
  title: string
  workspace: string
  workspaceId: number
  focusHistory: number
  urgent: boolean
  minimized: boolean
}

/** every window of one app; `windows` is most recently focused first */
export type AppGroup = {
  key: string
  name: string
  desktopId: string | null
  windows: Win[]
}

export type Item =
  | { kind: "app"; key: string; app: AppGroup; pinned: boolean; recent: boolean }
  | { kind: "separator"; key: string }
  | { kind: "minimized"; key: string; win: Win }
  | { kind: "stack"; key: string; path: string }
  | { kind: "trash"; key: string; full: boolean }
