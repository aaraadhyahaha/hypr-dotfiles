// Which installed app a window class, audio stream, notification or player belongs to, so
// its themed icon (Inlay) can stand in for it. Pure, so it can be unit tested.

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
