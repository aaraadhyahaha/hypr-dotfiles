// Tacet's few sounds (the "felt" set the user picked). Pure: the shell (sound.ts) and the lock screen share it.

export type Sound = "open" | "close" | "notice" | "done" | "warn"

const VOLUME = 0.6 // of the system's own volume, as judged on the prototype

export const soundArgv = (dir: string, name: Sound) => [
  "pw-play", "--media-role=Notification", `--volume=${VOLUME}`, `${dir}/${name}.wav`,
]

const GAP = 1000 // ms: notifications that arrive together make one sound

/** may a notification sound at `now`? */
export const noticeDue = (last: number, now: number) => now - last >= GAP || now < last

const LOW = [20, 10] // percent

/** the mark the charge just fell to while discharging, else null; `before` null: first reading */
export function lowMark(before: number | null, now: number, discharging: boolean): number | null {
  if (!discharging || before === null) return null
  return LOW.filter((mark) => before > mark && now <= mark).pop() ?? null
}
