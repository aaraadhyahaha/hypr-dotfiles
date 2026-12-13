import { Gdk, Gtk } from "ags/gtk4"
import { execAsync } from "ags/process"
import { createState } from "ags"
import { Motion } from "../../common/motion"
import Icon from "../../common/Icon"
import { bloomEnter, bloomTile, type Tone } from "../../common/bloom"

let menu: Gtk.MenuButton | null = null
// the Control Center's power button opens this menu
export const openPowerMenu = () => menu?.popup()

// shared with the launcher's `lock` / `suspend` / ... actions; `tone` is the menu tile's Bloom colour
export const POWER = {
  lock: { icon: "lock", text: "Lock", key: "L", cmd: ["loginctl", "lock-session"], danger: false, tone: "blue" as Tone },
  suspend: { icon: "bedtime", text: "Suspend", key: "S", cmd: ["systemctl", "suspend"], danger: false, tone: "violet" as Tone },
  logout: { icon: "logout", text: "Log out", key: "E", cmd: ["hyprctl", "dispatch", "hl.dsp.exit()"], danger: false, tone: "slate" as Tone },
  reboot: { icon: "restart_alt", text: "Restart", key: "R", cmd: ["systemctl", "reboot"], danger: true, tone: "amber" as Tone },
  shutdown: { icon: "power_settings_new", text: "Shut down", key: "P", cmd: ["systemctl", "poweroff"], danger: true, tone: "coral" as Tone },
}

export const runPower = (op: keyof typeof POWER) => execAsync(POWER[op].cmd).catch(console.error)

const ITEMS = Object.values(POWER)

export default function Power() {
  const [open, setOpen] = createState(false)
  let motion: Motion

  const run = (cmd: string[]) => {
    menu?.popdown()
    setOpen(false)
    execAsync(cmd).catch(console.error)
  }

  const tile = ({ icon, text, key, cmd, tone }: (typeof ITEMS)[number]) =>
    bloomTile({ icon, text, hint: key, tone, onClick: () => run(cmd) })

  // two columns of tiles; Shut down, the last, spans both
  const grid = new Gtk.Grid({ columnSpacing: 6, rowSpacing: 6, columnHomogeneous: true })
  ITEMS.forEach((it, i) => {
    const last = i === ITEMS.length - 1
    grid.attach(tile(it), last ? 0 : i % 2, Math.floor(i / 2), last ? 2 : 1, 1)
  })

  return (
    <menubutton
      class="power"
      $={(self) => {
        menu = self
        self.connect("notify::visible", () => setOpen(self.visible))
      }}
    >
      <Icon name="power_settings_new" class="lg" />
      <popover
        hasArrow={false}
        $={(self: Gtk.Popover) => {
          bloomEnter(self, motion, "top-right")
          // the key hints are live: L / S / E / R / P while the menu is open
          const keys = new Gtk.EventControllerKey()
          keys.connect("key-pressed", (_, keyval) => {
            const k = Gdk.keyval_name(Gdk.keyval_to_upper(keyval))
            const hit = ITEMS.find((i) => i.key === k)
            if (hit) run(hit.cmd)
            return Boolean(hit)
          })
          self.add_controller(keys)
        }}
      >
        <Motion origin="top-right" $={(self) => (motion = self)}>
          <box class="bloom power-menu" widthRequest={260}>
            {grid}
          </box>
        </Motion>
      </popover>
    </menubutton>
  )
}
