import { parseKey } from "../menu/keys.ts"
import type { Shortcut } from "../menu/types"

// Which menus the app in focus gets, what is in them, and how a shortcut is sent to it. Pure.
// Every shortcut was read from the app's own defaults and the user's config, except Chrome's and Zed's,
// which can't be read from their binaries. A row that has neither a shortcut nor `run` is dimmed.

export type Entry = null | {
  icon: string
  text: string
  key?: Shortcut
  /** for what has no shortcut: a command that asks the running app */
  run?: string[]
}

export type AppMenus = {
  /** the same for every window that shares these menus */
  id: string
  name: string
  /** the app's own way to quit; without it every window is asked to close */
  quit?: Shortcut
  /** the app's menu, above Hide and Quit */
  own: Entry[]
  /** between the app's menu and Window */
  menus: [name: string, entries: Entry[]][]
}

const r = (icon: string, text: string, key?: Shortcut, run?: string[]): Entry => ({ icon, text, key, run })

const editMenu = (...more: Entry[]): [string, Entry[]] => [
  "Edit",
  [
    r("undo", "Undo", "C Z"), r("redo", "Redo", "C S Z"), null,
    r("content_cut", "Cut", "C X"), r("content_copy", "Copy", "C C"), r("content_paste", "Paste", "C V"), r("", "Select All", "C A"), null,
    ...more,
  ],
]

type Browser = { privateText: string; privateKey: Shortcut; open?: Shortcut; save: Shortcut; history: Shortcut; bookmarkAll?: Shortcut }
const browserMenus = (b: Browser): AppMenus["menus"] => [
  ["File", [
    r("add", "New Tab", "C T"), r("web_asset", "New Window", "C N"), r("domino_mask", b.privateText, b.privateKey), r("arrow_outward", "Open File…", b.open), null,
    r("close", "Close Tab", "C W"), r("", "Close Window", "C S W"), r("download", "Save Page As…", b.save), null,
    r("print", "Print…", "C P"),
  ]],
  editMenu(r("search", "Find in Page…", "C F"), r("", "Find Again", "C G")),
  ["View", [
    r("refresh", "Reload Page", "C R"), r("", "Reload Without Cache", "C S R"), null,
    r("zoom_in", "Zoom In", "C +"), r("zoom_out", "Zoom Out", "C −"), r("", "Actual Size", "C 0"), null,
    r("code", "Page Source", "C U"), r("terminal", "Developer Tools", "C S I"), null,
    r("fullscreen", "Enter Full Screen", "F11"),
  ]],
  ["History", [
    r("arrow_back", "Back", "A ←"), r("arrow_forward", "Forward", "A →"), null,
    r("tab_recent", "Reopen Closed Tab", "C S T"), r("history", "Show All History", b.history), null,
    r("delete", "Clear Recent History…", "C S Del"),
  ]],
  ["Bookmarks", [
    r("star", "Bookmark This Tab…", "C D"), r("", "Bookmark All Tabs…", b.bookmarkAll), null,
    r("bookmarks", "Manage Bookmarks", "C S O"),
  ]],
]

type Editor = { close: string; sideBar: string; panel: string; view: Entry[] }
const editorMenus = (e: Editor): AppMenus["menus"] => [
  ["File", [
    r("add", "New File", "C N"), r("web_asset", "New Window", "C S N"), r("arrow_outward", "Open File…", "C O"), null,
    r("save", "Save", "C S"), r("save_as", "Save As…", "C S S"), null,
    r("close", e.close, "C W"), r("", "Close Window", "C S W"),
  ]],
  editMenu(r("search", "Find…", "C F"), r("find_replace", "Replace…", "C H"), r("", "Find in Files…", "C S F")),
  ["View", [
    r("terminal", "Command Palette…", "C S P"), null,
    r("dock_to_right", e.sideBar, "C B"), r("dock_to_bottom", e.panel, "C J"), null,
    ...e.view, null,
    r("fullscreen", "Enter Full Screen", "F11"),
  ]],
  ["Go", [
    r("draft", "Go to File…", "C P"), r("", "Go to Symbol in Editor…", "C S O"), r("", "Go to Symbol in Workspace…", "C T"), r("", "Go to Line…", "C G"), null,
    r("arrow_forward", "Go to Definition", "F12"),
  ]],
]

// name, the window classes it goes by, and the rest
type Curated = AppMenus & { classes: string[] }
const CURATED: Curated[] = [
  {
    id: "zen", name: "Zen", classes: ["zen", "zen-browser", "app.zen_browser.zen"], quit: "C Q",
    own: [r("info", "About Zen"), null, r("settings", "Settings…", "C ,"), r("extension", "Extensions…", "C S A")],
    // Zen takes Open File's and Bookmark All's keys away: C S D pins a tab there, and C S hides the sidebar
    menus: browserMenus({ privateText: "New Private Window", privateKey: "C S P", save: "C A S S", history: "C S H" }),
  },
  {
    id: "firefox", name: "Firefox", classes: ["firefox", "org.mozilla.firefox"], quit: "C Q",
    own: [r("info", "About Firefox"), null, r("settings", "Settings…", undefined, ["firefox", "about:preferences"]), r("extension", "Extensions…", "C S A")],
    menus: browserMenus({ privateText: "New Private Window", privateKey: "C S P", open: "C O", save: "C S", history: "C S H", bookmarkAll: "C S D" }),
  },
  {
    id: "chrome", name: "Chrome", classes: ["google-chrome", "com.google.chrome"],
    own: [
      r("info", "About Chrome"), null,
      r("settings", "Settings…", undefined, ["google-chrome-stable", "chrome://settings"]),
      r("extension", "Extensions…", undefined, ["google-chrome-stable", "chrome://extensions"]),
    ],
    menus: browserMenus({ privateText: "New Incognito Window", privateKey: "C S N", open: "C O", save: "C S", history: "C H", bookmarkAll: "C S D" }),
  },
  {
    id: "yazi", name: "Yazi", classes: ["yazi-files"],
    own: [r("help", "Show All Keys", "~")],
    menus: [
      ["File", [r("add", "New File or Folder…", "a"), r("arrow_outward", "Open", "Enter"), r("edit", "Rename…", "r"), null, r("delete", "Move to Trash", "d")]],
      ["Edit", [
        r("content_copy", "Copy", "y"), r("content_cut", "Cut", "x"), r("content_paste", "Paste", "p"), null,
        r("select_all", "Select All", "C A"), r("search", "Find…", "/"),
      ]],
      ["View", [r("visibility", "Show Hidden Files", "."), r("filter_alt", "Filter…", "f")]],
    ],
  },
  {
    id: "kitty", name: "kitty", classes: ["kitty"],
    own: [r("info", "About kitty"), null, r("settings", "Edit Config File…", "C S F2"), r("refresh", "Reload Config", "C S F5")],
    menus: [
      ["Shell", [
        r("add", "New Tab", "C S T"), r("splitscreen", "New Split", "C S Enter"), r("web_asset", "New Window", "C S N"), null,
        r("close", "Close Split", "C S W"), r("", "Close Tab", "C S Q"),
      ]],
      ["Edit", [
        r("content_copy", "Copy", "C S C"), r("content_paste", "Paste", "C S V"), null,
        r("add_reaction", "Insert Character…", "C S U"), r("link", "Open Link…", "C S E"),
      ]],
      ["View", [
        r("zoom_in", "Bigger Text", "C S +"), r("zoom_out", "Smaller Text", "C S −"), r("", "Default Text Size", "C S ⌫"), null,
        r("history", "Show Scrollback", "C S H"), r("delete", "Reset Terminal", "C S Del"),
      ]],
    ],
  },
  {
    id: "code", name: "Code", classes: ["code", "com.microsoft.vscode", "code-url-handler"], quit: "C Q",
    own: [r("info", "About Code"), null, r("settings", "Settings…", "C ,"), r("extension", "Extensions…", "C S X")],
    menus: editorMenus({
      close: "Close Editor", sideBar: "Show or Hide Side Bar", panel: "Show or Hide Panel",
      view: [r("zoom_in", "Zoom In", "C +"), r("zoom_out", "Zoom Out", "C −")], // its reset is on the number pad only
    }),
  },
  {
    id: "zed", name: "Zed", classes: ["dev.zed.zed", "zed"], quit: "C Q",
    own: [r("info", "About Zed"), null, r("settings", "Settings…", "C ,"), r("extension", "Extensions…", "C S X")],
    menus: editorMenus({
      close: "Close Tab", sideBar: "Show or Hide Left Dock", panel: "Show or Hide Bottom Dock",
      view: [r("zoom_in", "Bigger Text", "C +"), r("zoom_out", "Smaller Text", "C −"), r("", "Default Text Size", "C 0")],
    }),
  },
  {
    id: "obsidian", name: "Obsidian", classes: ["obsidian", "md.obsidian.obsidian"],
    own: [r("info", "About Obsidian"), null, r("settings", "Settings…", "C ,"), r("help", "Obsidian Help", "F1")],
    menus: [
      ["File", [
        r("add", "New Note", "C N"), r("tab", "New Tab", "C T"), r("arrow_outward", "Open Note…", "C O"), null,
        r("save", "Save", "C S"), null,
        r("close", "Close Tab", "C W"), r("", "Close Window", "C S W"),
      ]],
      editMenu(r("search", "Find…", "C F"), r("find_replace", "Replace…", "C H"), r("", "Search All Notes…", "C S F")),
      ["View", [
        r("terminal", "Command Palette…", "C P"), null,
        r("menu_book", "Reading View", "C E"), r("graph_3", "Graph View", "C G"), null,
        r("arrow_back", "Back", "C A ←"), r("arrow_forward", "Forward", "C A →"), null,
        r("", "Actual Size", "C 0"),
      ]],
    ],
  },
]
export const curated: readonly AppMenus[] = CURATED

/** `name`: the installed app's own name, when there is one */
export function menusFor(cls: string, title: string, name?: string | null): AppMenus {
  const c = cls.toLowerCase()
  const id = c === "kitty" && title.startsWith("Yazi:") ? "yazi" : undefined // Yazi run in a terminal
  const found = CURATED.find((a) => (id ? a.id === id : a.classes.includes(c)))
  if (found) return found
  const shown = name || cls.split(".").pop() || "App"
  return { id: `class:${c}`, name: shown, own: [r("info", `About ${shown}`)], menus: [] }
}

// a key as a menu shows it → its xkb name. Hyprland finds a key by what it types without Shift, so "+" is
// the "=" key: every app here takes that for zooming in
const KEYSYM: Record<string, string> = {
  "←": "Left", "→": "Right", "↑": "Up", "↓": "Down", Del: "Delete", "⌫": "BackSpace", Enter: "Return", Space: "space", Tab: "Tab", Esc: "Escape",
  "+": "equal", "−": "minus", ",": "comma", ".": "period", "/": "slash", "`": "grave",
}
const MODS = { C: "CTRL", S: "SHIFT", A: "ALT", W: "SUPER" }

/** "C S T" → what `send_shortcut` takes. null: no such key */
export function sendable(s: Shortcut): { mods: string; key: string } | null {
  const p = parseKey(s)
  if (!p) return null
  const mods = p.mods.map((m) => MODS[m])
  if (p.key === "~") return { mods: [...mods, "SHIFT"].join(" "), key: "grave" }
  const key = KEYSYM[p.key] ?? (/^[a-z0-9]$/i.test(p.key) ? p.key.toLowerCase() : /^F([1-9]|1[0-2])$/.test(p.key) ? p.key : null)
  return key === null ? null : { mods: mods.join(" "), key }
}

/** a long name keeps its start and its end */
export function clip(text: string, max = 48): string {
  const c = [...text]
  if (c.length <= max) return text
  const tail = Math.floor((max - 1) / 3)
  return `${c.slice(0, max - 1 - tail).join("").trimEnd()}…${c.slice(-tail).join("").trimStart()}`
}

export type Focus = { address: string; cls: string; title: string }

/**
 * The window the bar is about. A layer that takes the keyboard (a menu, the launcher) can leave Hyprland
 * without a focused window: the last one counts for as long as it is on the workspace in view.
 */
export const focusAfter = (now: Focus | null, last: Focus | null, lastInView: boolean): Focus | null => now ?? (lastInView ? last : null)
