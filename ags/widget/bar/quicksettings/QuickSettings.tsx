import { Gdk, Gtk } from "ags/gtk4"
import AstalNetwork from "gi://AstalNetwork?version=0.1"
import AstalBluetooth from "gi://AstalBluetooth?version=0.1"
import AstalWp from "gi://AstalWp?version=0.1"
import AstalNotifd from "gi://AstalNotifd?version=0.1"
import { opForKey } from "../../../service/powerModel"
import { Motion, ENTER } from "../../common/motion"
import {
  open, setOpen, setPopover, pillNight, pillAwake, page, setPage, glassMode, pickGlassMode, GAP, CARD_RADIUS,
} from "./cc"
import Icon from "../../common/Icon"
import { wifiIcon, btIcon, volumeIcon } from "../../common/icons"
import Sliders from "./Sliders"
import MediaMini from "./MediaMini"
import { Wifi, Bluetooth, Dnd, Awake, NightLight, MicMute, Doors } from "./Modules"
import WifiPanel from "./WifiPanel"
import BluetoothPanel from "./BluetoothPanel"
import AudioPanel from "./AudioPanel"
import PowerPanel, { cancelPower, powerKey } from "./PowerPanel"
import { openSettings } from "../../settings/open"
import { awake, setCaffeine, watchCaffeine } from "../../../service/caffeine"
import { contextMenu } from "../common/barMenu"
import { bloomEnter, bloomFrame } from "../../common/bloom"
import GlassSurface, { flatSurface, type GlassSurfaceProps } from "../../common/GlassSurface"
import { enterWhenInked, warmGlass, FLOOR, LARGE_FLOOR, MODULE_PARAMS } from "../../common/glassPopover"
import { glassAvailable } from "../glass/lib"

// CSS class → corner radius of each glass module. A surface holds at most 8, so the grid is three.
const TOP_SHAPES = {
  "cc-capsule": 999,
  "cc-media": CARD_RADIUS,
}
const SLIDER_SHAPES = { "cc-slider": CARD_RADIUS }
const ACTION_SHAPES = { "cc-round": 999, "cc-capsule": 999 }
const PANEL_RADIUS = 32
const SHAPE_FLOOR = { "cc-media": LARGE_FLOOR }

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

// the modules and the pages that replace them, for the popover below or, `flat`, on the menu bar's own
// card (status/corner.ts)
export function ControlCenter({ flat = false }: { flat?: boolean }) {
  const Surface = (props: GlassSurfaceProps) =>
    flat ? (flatSurface(props.children, props.shapes) as unknown as JSX.Element) : <GlassSurface {...props} />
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
        class={flat || glassAvailable() ? "bloom large cc cc-live" : "bloom large cc"}
        orientation={Gtk.Orientation.VERTICAL}
        spacing={GAP}
      >
        <Surface
          mode={glassMode}
          shapes={TOP_SHAPES}
          shapeTint={SHAPE_FLOOR}
          radius={CARD_RADIUS}
          rim
          params={MODULE_PARAMS}
          tintSpec={FLOOR}
          snapIn
          class="cc-glass"
        >
          <box spacing={GAP}>
            <box orientation={Gtk.Orientation.VERTICAL} spacing={GAP}>
              <Wifi />
              <Bluetooth />
            </box>
            <MediaMini />
          </box>
        </Surface>
        <Surface
          mode={glassMode}
          shapes={SLIDER_SHAPES}
          radius={CARD_RADIUS}
          rim
          params={MODULE_PARAMS}
          tintSpec={FLOOR}
          snapIn
          class="cc-glass"
        >
          <Sliders />
        </Surface>
        <Surface
          mode={glassMode}
          shapes={ACTION_SHAPES}
          radius={999}
          rim
          params={MODULE_PARAMS}
          tintSpec={FLOOR}
          snapIn
          class="cc-glass"
        >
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
        </Surface>
      </box>
      <box $type="named" name="wifi">
        <Surface mode={glassMode} radius={PANEL_RADIUS} rim snapIn params={MODULE_PARAMS} tintSpec={LARGE_FLOOR}>
          <WifiPanel />
        </Surface>
      </box>
      <box $type="named" name="bt">
        <Surface mode={glassMode} radius={PANEL_RADIUS} rim snapIn params={MODULE_PARAMS} tintSpec={LARGE_FLOOR}>
          <BluetoothPanel />
        </Surface>
      </box>
      <box $type="named" name="audio">
        <Surface mode={glassMode} radius={PANEL_RADIUS} rim snapIn params={MODULE_PARAMS} tintSpec={LARGE_FLOOR}>
          <AudioPanel />
        </Surface>
      </box>
      <box $type="named" name="power">
        <Surface mode={glassMode} radius={PANEL_RADIUS} rim snapIn params={MODULE_PARAMS} tintSpec={LARGE_FLOOR}>
          <PowerPanel />
        </Surface>
      </box>
    </Gtk.Stack>
  )
}

// bar pill (keep awake · night light · wifi · bluetooth · volume; scroll = volume, middle-click = mute)
// and the Control Center popover, which also hosts the Wi-Fi / Bluetooth / Audio panels
export default function QuickSettings() {
  const wifi = AstalNetwork.get_default().wifi
  const bt = AstalBluetooth.get_default()
  const speaker = AstalWp.get_default()!.audio.defaultSpeaker
  const notifd = AstalNotifd.get_default()
  let motion: Motion
  watchCaffeine()

  const keys = (pop: Gtk.Popover) => {
    const { press, release, clear } = pageKeys()
    const ctl = new Gtk.EventControllerKey()
    ctl.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
    ctl.connect("key-pressed", (_, keyval, _code, mods) => press(keyval, mods))
    ctl.connect("key-released", (_, keyval) => release(keyval))
    pop.connect("notify::visible", clear)
    pop.add_controller(ctl)
  }
  // live Liquid Glass: modules float with no panel behind them, and each panel is one shape
  const glass = glassAvailable()

  // popup() from the keybind doesn't check the button, so open state is a class
  return (
    <menubutton
      class={open.as((o) => (o ? "cc-btn open" : "cc-btn"))}
      $={contextMenu(() => [
        { icon: speaker.mute ? "volume_up" : "volume_off", text: speaker.mute ? "Unmute Sound" : "Mute Sound", act: () => (speaker.mute = !speaker.mute) },
        { icon: "do_not_disturb_on", text: "Do Not Disturb", on: notifd.dontDisturb, act: () => (notifd.dontDisturb = !notifd.dontDisturb) },
        { icon: "coffee", text: "Keep Screen Awake", on: awake.get(), act: () => setCaffeine(!awake.get()) },
        { icon: "settings", text: "Sound Settings", act: () => openSettings("sound") },
      ])}
    >
      <box class="cc-pill" spacing={6}>
        <Gtk.EventControllerScroll
          flags={Gtk.EventControllerScrollFlags.VERTICAL}
          onScroll={(_, _dx, dy) => {
            speaker.volume = Math.max(0, Math.min(1, speaker.volume - dy * 0.05))
          }}
        />
        <Gtk.GestureClick button={2} onPressed={() => (speaker.mute = !speaker.mute)} />
        <box visible={pillAwake}>
          <Icon name="coffee" fill />
        </box>
        <box visible={pillNight}>
          <Icon name="nightlight" fill class="cc-pill-night" />
        </box>
        {wifi && <Icon name={wifiIcon(wifi)} fill />}
        <Icon name={btIcon(bt)} fill />
        <Icon name={volumeIcon(speaker)} fill />
      </box>
      <popover
        class="bloom-pop"
        hasArrow={false}
        $={(self: Gtk.Popover) => {
          setPopover(self)
          keys(self)
          self.connect("notify::visible", () => {
            setOpen(self.visible)
            if (!self.visible) setPage("cc")
          })
          if (glass) {
            bloomFrame(self, motion)
            // runs before the first frame is drawn
            self.connect("show", () => pickGlassMode())
            enterWhenInked(self, motion)
            warmGlass(self)
          } else bloomEnter(self, motion, "top-right")
          // a panel replaces the Control Center in place and arrives like a fresh popover
          const enter = glass ? ENTER.glass : ENTER.bloomLarge
          page.subscribe(() => self.visible && page.get() !== "cc" && motion.animate(enter))
        }}
      >
        <Motion origin="top" $={(self) => (motion = self)}>
          {/* "large" on the Stack (the Motion's child) makes bloomEnter slide without scaling */}
          <ControlCenter />
        </Motion>
      </popover>
    </menubutton>
  )
}
