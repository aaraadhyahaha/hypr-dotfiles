import { Gdk, Gtk } from "ags/gtk4"
import { createState, onCleanup } from "ags"
import { timeout, type Timer } from "ags/time"
import { ARM_HOLD, opForKey, POWER, POWER_OPS, pressPower, type Armed, type PowerOp } from "../../../service/powerModel"
import { runPower } from "../../../service/power"
import { closeCC, page, togglePage } from "./cc"
import { Panel, Row } from "./Panel"

// The power page, in the Control Center's place under its title. Lock Screen and Sleep run at once; what closes your apps asks for a
// second press within ARM_HOLD.
const [armed, setArmed] = createState<Armed>(null)
let timer: Timer | null = null

const disarm = () => {
  timer?.cancel()
  timer = null
  setArmed(null)
}

function press(op: PowerOp) {
  const r = pressPower(op, armed.get(), Date.now())
  if (r.run) {
    closeCC()
    runPower(op)
    return
  }
  if (r.armed === armed.get()) return
  disarm()
  setArmed(r.armed)
  timer = timeout(ARM_HOLD, disarm)
}

/** opens the page with `op` pressed once already: picking "Restart…" in a menu was the first press */
export function askPower(op: PowerOp) {
  togglePage("power")
  if (page.peek() !== "power") return // no bar to open it on
  disarm()
  press(op)
}

// L / S / E / R / P, while the page shows
function powerKey(keyval: number): boolean {
  const op = opForKey(Gdk.keyval_name(keyval))
  if (op) press(op)
  return !!op
}

// Esc takes back a first press before it leaves the page
function cancelPower(): boolean {
  if (!armed.get()) return false
  disarm()
  return true
}

// the page's keys, before the bar's own Escape. A held key repeats: only its first press counts
export function pageKeys() {
  const held = new Set<number>()
  return {
    press(keyval: number, mods: Gdk.ModifierType): boolean {
      if (keyval === Gdk.KEY_Escape) {
        if (!cancelPower()) togglePage("cc")
        return true
      }
      if (mods & (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.ALT_MASK | Gdk.ModifierType.SUPER_MASK)) return false
      const enter = keyval === Gdk.KEY_Return || keyval === Gdk.KEY_KP_Enter || keyval === Gdk.KEY_space
      if (held.has(keyval)) return enter || !!opForKey(Gdk.keyval_name(keyval))
      held.add(keyval)
      return powerKey(keyval)
    },
    release: (keyval: number) => void held.delete(keyval),
    clear: () => held.clear(),
  }
}

export default function PowerPanel() {
  onCleanup(page.subscribe(disarm))
  return (
    <Panel tone="slate" title="Power">
      <box orientation={Gtk.Orientation.VERTICAL} spacing={2}>
        {POWER_OPS.map((op) => {
          const { icon, text, key, sub } = POWER[op]
          const waits = armed.as((a) => a?.op === op)
          return (
            <Row
              icon={icon}
              title={waits.as((w) => (w ? `Press again to ${text.toLowerCase()}` : text))}
              sub={waits.as((w) => (w ? "Cancels by itself" : sub))}
              end={<label class="pnl-row-end pnl-key" label={key} />}
              armed={waits}
              onClick={() => press(op)}
            />
          )
        })}
      </box>
    </Panel>
  )
}
