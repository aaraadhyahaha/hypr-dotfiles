import { Gdk, Gtk } from "ags/gtk4"
import { execAsync } from "ags/process"
import Icon from "../../common/Icon"
import { Action, ModulePopover } from "../../common/modules"
import { GAP } from "../quicksettings/cc"

let menu: Gtk.MenuButton | null = null
// the Control Center's power button opens this menu
export const openPowerMenu = () => menu?.popup()

// shared with the launcher's `lock` / `suspend` / ... actions
export const POWER = {
  lock: { icon: "lock", text: "Lock", key: "L", cmd: ["loginctl", "lock-session"], danger: false },
  suspend: { icon: "bedtime", text: "Suspend", key: "S", cmd: ["systemctl", "suspend"], danger: false },
  logout: { icon: "logout", text: "Log out", key: "E", cmd: ["hyprctl", "dispatch", "hl.dsp.exit()"], danger: false },
  reboot: { icon: "restart_alt", text: "Restart", key: "R", cmd: ["systemctl", "reboot"], danger: true },
  shutdown: { icon: "power_settings_new", text: "Shut down", key: "P", cmd: ["systemctl", "poweroff"], danger: true },
}

export const runPower = (op: keyof typeof POWER) => execAsync(POWER[op].cmd).catch(console.error)

const ITEMS = Object.values(POWER)

export default function Power() {
  const run = (cmd: string[]) => {
    menu?.popdown()
    execAsync(cmd).catch(console.error)
  }
  // the key hints are live: L / S / E / R / P while the menu is open
  const keys = (pop: Gtk.Popover) => {
    const ctl = new Gtk.EventControllerKey()
    ctl.connect("key-pressed", (_, keyval) => {
      const k = Gdk.keyval_name(Gdk.keyval_to_upper(keyval))
      const hit = ITEMS.find((i) => i.key === k)
      if (hit) run(hit.cmd)
      return Boolean(hit)
    })
    pop.add_controller(ctl)
  }
  const action = ({ icon, text, key, cmd }: (typeof ITEMS)[number], width = 2) => (
    <Action icon={icon} title={text} hint={key} width={width} onClick={() => run(cmd)} />
  )

  return (
    <menubutton class="power" $={(self) => (menu = self)}>
      <Icon name="power_settings_new" class="lg" />
      <ModulePopover class="power-menu" height={260} setup={keys}>
        <box spacing={GAP}>
          {action(POWER.lock)}
          {action(POWER.suspend)}
        </box>
        <box spacing={GAP}>
          {action(POWER.logout)}
          {action(POWER.reboot)}
        </box>
        {action(POWER.shutdown, 4)}
      </ModulePopover>
    </menubutton>
  )
}
