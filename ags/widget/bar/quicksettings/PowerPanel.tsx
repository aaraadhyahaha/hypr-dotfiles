import { Gdk, Gtk } from "ags/gtk4"
import { createState, onCleanup } from "ags"
import { timeout, type Timer } from "ags/time"
import { ARM_HOLD, opForKey, POWER, POWER_OPS, pressPower, type Armed, type PowerOp } from "../../../service/powerModel"
import { runPower } from "../../../service/power"
import { closeCC, page } from "./cc"
import { Panel, Row } from "./Panel"

// The Control Center's power page. Lock and Suspend run at once; what closes your apps asks for a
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

// L / S / E / R / P, while the page shows
export function powerKey(keyval: number): boolean {
  const op = opForKey(Gdk.keyval_name(keyval))
  if (op) press(op)
  return !!op
}

// Esc takes back a first press before it leaves the page
export function cancelPower(): boolean {
  if (!armed.get()) return false
  disarm()
  return true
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
