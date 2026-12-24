// Pure: what the admin password prompt says (auth.prompt).
export type Details = Record<string, string>
export type Wording = { title: string; message: string; code: boolean }

/** One line of plain text: a program chooses these words, and must not be able to fake lines or reorder them. */
export const plain = (s: string) =>
  s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "").trim()

/** what a command line starts: `env` only starts something else */
export function programOf(command: string): string {
  const words = command.split(" ").filter(Boolean)
  if (/(^|\/)env$/.test(words[0] ?? "") && words.length > 1) {
    do words.shift()
    while (words.length > 1 && /^(-|\w+=)/.test(words[0]))
  }
  return words[0]?.split("/").pop() || command
}

/** the command in pkexec's own command line, without pkexec and its options */
export function pkexecCommand(cmdline: string): string {
  const words = cmdline.split(" ").filter(Boolean)
  if (!/(^|\/)pkexec$/.test(words.shift() ?? "")) return ""
  while (words[0]?.startsWith("-")) if (/^(-u|--user)$/.test(words.shift()!)) words.shift()
  return words.join(" ")
}

/**
 * The title and, where the title doesn't say it all, a line below it. A command run as another user is always shown whole:
 * polkit's sentence shortens a long one ("..."), then it comes from `cmdline`, the asking pkexec's own.
 */
export function wording(message: string, cmdline = ""): Wording {
  const said = plain(message)
  const run = said.match(/^Authentication is (?:needed|required) to run [`'‘](.+)['’] as (?:the super user|user (.+?))\.?$/)
  if (run) {
    const command = (run[1].includes("...") && pkexecCommand(plain(cmdline))) || run[1]
    return { title: `Run ${programOf(command)} as ${run[2] ?? "administrator"}?`, message: command, code: true }
  }
  const to = said.match(/^Authentication is (?:needed|required) to (.+?)\.?$/)
  if (to) return { title: `${to[1][0].toUpperCase()}${to[1].slice(1)}?`, message: "", code: false }
  return { title: "Allow this change?", message: said && said.replace(/\.?$/, "."), code: false }
}

/** whose password: one's own if polkit takes it, else the first it does */
export const pickUid = (uids: number[], self: number): number | null => (uids.includes(self) ? self : (uids[0] ?? null))

/**
 * The app a request comes from: the nearest process with a window, from `chain` (the asking process, its parent, …).
 * Everything started from the shell has the shell as an ancestor, which says nothing: the chain ends there.
 */
export function askerOf<T extends { pid: number }>(chain: number[], windows: T[], shell: number): T | null {
  for (const pid of chain) {
    if (pid === shell) return null
    const w = windows.find((x) => x.pid === pid)
    if (w) return w
  }
  return null
}
