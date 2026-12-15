import { Gtk } from "ags/gtk4"
import AstalNetwork from "gi://AstalNetwork?version=0.1"
import AstalBluetooth from "gi://AstalBluetooth?version=0.1"
import AstalWp from "gi://AstalWp?version=0.1"
import { Motion, ENTER } from "../../common/motion"
import { open, setOpen, setPopover, nightOn, page, setPage, GAP } from "./cc"
import Icon from "../../common/Icon"
import { wifiIcon, btIcon, volumeIcon } from "../../common/icons"
import Sliders from "./Sliders"
import MediaMini from "./MediaMini"
import { Wifi, Bluetooth, Dnd, NightLight, DarkMode, Actions } from "./Modules"
import GLib from "gi://GLib"
import WifiPanel from "./WifiPanel"
import BluetoothPanel from "./BluetoothPanel"
import AudioPanel from "./AudioPanel"
import { bloomEnter } from "../../common/bloom"

// bar pill (night light · wifi · bluetooth · volume; scroll = volume, middle-click = mute)
// and the Control Center popover, which also hosts the Wi-Fi / Bluetooth / Audio panels
export default function QuickSettings() {
  const wifi = AstalNetwork.get_default().wifi
  const bt = AstalBluetooth.get_default()
  const speaker = AstalWp.get_default()!.audio.defaultSpeaker
  let motion: Motion

  // popup() from the keybind doesn't check the button, so open state is a class
  return (
    <menubutton class={open.as((o) => (o ? "cc-btn open" : "cc-btn"))}>
      <box class="cc-pill" spacing={6}>
        <Gtk.EventControllerScroll
          flags={Gtk.EventControllerScrollFlags.VERTICAL}
          onScroll={(_, _dx, dy) => {
            speaker.volume = Math.max(0, Math.min(1, speaker.volume - dy * 0.05))
          }}
        />
        <Gtk.GestureClick button={2} onPressed={() => (speaker.mute = !speaker.mute)} />
        <box visible={nightOn}>
          <Icon name="nightlight" fill class="cc-pill-night" />
        </box>
        {wifi && <Icon name={wifiIcon(wifi)} fill />}
        <Icon name={btIcon(bt)} fill />
        <Icon name={volumeIcon(speaker)} fill />
      </box>
      <popover
        class="bloom-pop"
        hasArrow={false}
        $={(self) => {
          setPopover(self)
          self.connect("notify::visible", () => {
            setOpen(self.visible)
            if (!self.visible) setPage("cc")
          })
          bloomEnter(self, motion, "top-right")
          // a panel replaces the Control Center in place and grows in like a fresh popover
          page.subscribe(() => self.visible && page.get() !== "cc" && motion.animate(ENTER.bloomLarge))
        }}
      >
        <Motion origin="top" $={(self) => (motion = self)}>
          {/* "large" on the Stack (the Motion's child) makes bloomEnter slide without scaling */}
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
              class={`bloom large cc style-${GLib.getenv("CC_STYLE") ?? "glass"}`}
              orientation={Gtk.Orientation.VERTICAL}
              spacing={GAP}
            >
              <box spacing={GAP}>
                <box orientation={Gtk.Orientation.VERTICAL} spacing={GAP}>
                  <Wifi />
                  <Bluetooth />
                </box>
                <MediaMini />
              </box>
              <box spacing={GAP}>
                <Dnd />
                <NightLight />
                <DarkMode />
              </box>
              <Sliders />
              <Actions />
            </box>
            <box $type="named" name="wifi">
              <WifiPanel />
            </box>
            <box $type="named" name="bt">
              <BluetoothPanel />
            </box>
            <box $type="named" name="audio">
              <AudioPanel />
            </box>
          </Gtk.Stack>
        </Motion>
      </popover>
    </menubutton>
  )
}
