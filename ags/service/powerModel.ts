// Pure: the power actions, with the one name each goes by everywhere, and the second press that ends a session.

// risky: it closes your apps, so the power page asks twice and the launcher never puts it first
export const POWER = {
  lock: { icon: "lock", text: "Lock Screen", key: "L", sub: "Your apps keep running", cmd: ["loginctl", "lock-session"], risky: false },
  suspend: { icon: "bedtime", text: "Sleep", key: "S", sub: "Keeps your apps open", cmd: ["systemctl", "suspend"], risky: false },
  logout: { icon: "logout", text: "Log Out", key: "E", sub: "Closes your open apps", cmd: ["hyprctl", "dispatch", "hl.dsp.exit()"], risky: true },
  reboot: { icon: "restart_alt", text: "Restart", key: "R", sub: "Closes your open apps", cmd: ["systemctl", "reboot"], risky: true },
  shutdown: { icon: "power_settings_new", text: "Shut Down", key: "P", sub: "Closes your open apps", cmd: ["systemctl", "poweroff"], risky: true },
}
export type PowerOp = keyof typeof POWER
export const POWER_OPS = Object.keys(POWER) as PowerOp[]

export const ARM_HOLD = 3000 // ms the first press waits for the second ($arm-hold in _panels.scss)
export const ARM_GUARD = 400 // ms after it in which a second press is a double click, not a decision

export type Armed = { op: PowerOp; at: number } | null

// a press on `op` at `now` (ms): run it, or arm it
export function pressPower(op: PowerOp, armed: Armed, now: number): { run: boolean; armed: Armed } {
  if (!POWER[op].risky) return { run: true, armed: null }
  const age = armed?.op === op ? now - armed.at : Infinity
  if (age < ARM_GUARD) return { run: false, armed }
  if (age <= ARM_HOLD) return { run: true, armed: null }
  return { run: false, armed: { op, at: now } }
}

export const opForKey = (key: string | null): PowerOp | undefined =>
  POWER_OPS.find((op) => POWER[op].key === key?.toUpperCase())
