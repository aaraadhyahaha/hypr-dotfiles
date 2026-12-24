import { Gdk, Gtk } from "ags/gtk4"
import { opForKey } from "../../../service/powerModel"
import { flatSurface } from "../../common/GlassSurface"
import { page, setPage, GAP } from "./cc"
import Sliders from "./Sliders"
import MediaMini from "./MediaMini"
import { Wifi, Bluetooth, Dnd, Awake, NightLight, MicMute, Doors } from "./Modules"
import WifiPanel from "./WifiPanel"
import BluetoothPanel from "./BluetoothPanel"
import AudioPanel from "./AudioPanel"
import PowerPanel, { cancelPower, powerKey } from "./PowerPanel"

const TILES = ["cc-capsule", "cc-media", "cc-slider", "cc-round"]
const Tiles = ({ children }: { children: JSX.Element }) => flatSurface(children, TILES)
const Page = ({ children }: { children: JSX.Element }) => flatSurface(children)

// a page's keys, before its holder's own Escape. A held key repeats: only its first press counts
export function pageKeys() {
  const held = new Set<number>()
  return {
    press(keyval: number, mods: Gdk.ModifierType): boolean {
      if (page.get() === "cc") return false
      if (keyval === Gdk.KEY_Escape) {
        if (!(page.get() === "power" && cancelPower())) setPage("cc")
        return true
      }
      if (page.get() !== "power" || mods & (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.ALT_MASK | Gdk.ModifierType.SUPER_MASK)) return false
      const enter = keyval === Gdk.KEY_Return || keyval === Gdk.KEY_KP_Enter || keyval === Gdk.KEY_space
      if (held.has(keyval)) return enter || !!opForKey(Gdk.keyval_name(keyval))
      held.add(keyval)
      return powerKey(keyval)
    },
    release: (keyval: number) => void held.delete(keyval),
    clear: () => held.clear(),
  }
}

// what the Control Center shows, and the pages that replace it: a panel of the menu bar (status/corner.ts)
export function ControlCenter() {
  return (
    <Gtk.Stack
      class="large"
      visibleChildName={page}
      hhomogeneous={false}
      vhomogeneous={false}
      transitionType={Gtk.StackTransitionType.NONE}
    >
      <box
        $type="named"
        name="cc"
        class="bloom large cc cc-live"
        orientation={Gtk.Orientation.VERTICAL}
        spacing={GAP}
      >
        <Tiles>
          <box spacing={GAP}>
            <box orientation={Gtk.Orientation.VERTICAL} spacing={GAP}>
              <Wifi />
              <Bluetooth />
            </box>
            <MediaMini />
          </box>
        </Tiles>
        <Tiles>
          <Sliders />
        </Tiles>
        <Tiles>
          <box orientation={Gtk.Orientation.VERTICAL} spacing={GAP}>
            {/* what you turn on for a while; anything set and forgotten stays out of here */}
            <box spacing={GAP}>
              <Dnd />
              <Awake />
              <NightLight />
              <MicMute />
            </box>
            <Doors />
          </box>
        </Tiles>
      </box>
      <box $type="named" name="wifi">
        <Page>
          <WifiPanel />
        </Page>
      </box>
      <box $type="named" name="bt">
        <Page>
          <BluetoothPanel />
        </Page>
      </box>
      <box $type="named" name="audio">
        <Page>
          <AudioPanel />
        </Page>
      </box>
      <box $type="named" name="power">
        <Page>
          <PowerPanel />
        </Page>
      </box>
    </Gtk.Stack>
  )
}
