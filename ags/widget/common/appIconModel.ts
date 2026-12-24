// Which installed app a window class, audio stream, notification or player belongs to, so
// its themed icon (Pane) can stand in for it. Pure, so it can be unit tested.

export type AppEntry = {
  id: string // desktop file id, with or without ".desktop"
  wmClass?: string | null
  name?: string | null
  exec?: string | null
}

// launchers that start other programs: sharing one says nothing about the app
const WRAPPERS = ["env", "sh", "bash", "flatpak", "gapplication", "python", "python3", "electron", "java"]

const norm = (s?: string | null) =>
  (s ?? "")
    .trim()
    .toLowerCase()
    .replace(/\.desktop$/, "")

const base = (path?: string | null) => norm(path).split("/").pop()!

const FIELDS: ((a: AppEntry) => string)[] = [
  (a) => norm(a.id),
  (a) => norm(a.wmClass),
  (a) => norm(a.name),
  (a) => (WRAPPERS.includes(base(a.exec)) ? "" : base(a.exec)),
]

// Hints are tried in order, most specific first; each against id, WM class, name, program.
export function matchApp<T extends AppEntry>(hints: (string | null | undefined)[], apps: T[]): T | null {
  for (const hint of hints.map(norm)) {
    if (!hint) continue
    for (const field of FIELDS) {
      const app = apps.find((a) => field(a) === hint)
      if (app) return app
    }
  }
  return null
}

// launchers whose own name says more than the menu needs, by desktop id (without ".desktop")
const NAMES: Record<string, string> = { lstopo: "lstopo" }

// after a name, these only say how it was packaged or what kind of thing it is
const NOISE = [
  /\s*[([]\s*(?:version\s+)?v?\d+(?:\.\d+)+[^)\]]*[)\]]$/i, // "(0.16.0)"
  /\s+(?:v\d+(?:\.\d+)*|\d+\.\d+(?:\.\d+)*)$/i, // "v2", "4.2"
  /(?:\s+-)?(?:\s+(?:AppImage|Flatpak)|\s*[([](?:AppImage|Flatpak)[)\]])$/i,
]

// dropped only after a single word that is a name of its own: "mpv Media Player", not "Simple Media Player"
const TAIL = /^(\S+)\s+(?:Media Player|File Manager)$/i
const PLAIN = ["audio", "video", "music", "simple", "default", "system", "gnome", "kde", "xfce", "universal", "dual", "my", "the", "a"]

/** A launcher's name without the noise; the name itself when unsure. */
export function cleanName(name: string, id?: string | null): string {
  const known = NAMES[(id ?? "").replace(/\.desktop$/, "")]
  if (known) return known
  let out = name.trim()
  for (let before = ""; before !== out; ) {
    before = out
    for (const noise of NOISE) out = out.replace(noise, "").trim() || out
    const head = TAIL.exec(out)?.[1]
    if (head && !PLAIN.includes(head.toLowerCase())) out = head
  }
  return out || name
}
