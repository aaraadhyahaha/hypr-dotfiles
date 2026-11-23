import { Gtk } from "ags/gtk4"
import AstalNetwork from "gi://AstalNetwork?version=0.1"
import AstalBluetooth from "gi://AstalBluetooth?version=0.1"
import AstalWp from "gi://AstalWp?version=0.1"
import { Motion, ENTER, onShow } from "../../common/motion"
import { open, setOpen, setPopover, nightOn, page, setPage } from "./cc"
import Icon from "../../common/Icon"
import { wifiIcon, btIcon, volumeIcon } from "../../common/icons"
import Header from "./Header"
import Pair from "./Pair"
import Tiles from "./Tiles"
import Sliders from "./Sliders"
import MediaMini from "./MediaMini"
import Stats from "./Stats"
import ThemeMode from "./ThemeMode"
import Footer from "./Footer"
import WifiPanel from "./WifiPanel"
import BluetoothPanel from "./BluetoothPanel"
import AudioPanel from "./AudioPanel"
import GlassSurface from "../../common/GlassSurface"

// bar pill (night light · wifi · bluetooth · volume; scroll = volume, middle-click = mute)
// and the Control Center popover, which also hosts the Wi-Fi / Bluetooth / Audio panels
// static nested glass under the glass surface (an ink platter with `.on` turns accent)
const CC_PLATTERS = {
  "cc-card": "ink",
  "cc-half": "ink",
  "cc-tile": "ink",
  "cc-round": { tint: "ink", radius: 999 },
  "pnl-app-tile": { tint: "ink", radius: 6 },
} as const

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
        class="qs-pop"
        hasArrow={false}
        $={(self) => {
          setPopover(self)
          self.connect("notify::visible", () => {
            setOpen(self.visible)
            if (!self.visible) setPage("cc")
          })
          onShow(self, motion, ENTER.popover)
          // a panel replaces the Control Center in place and grows in like a fresh popover
          page.subscribe(() => self.visible && page.get() !== "cc" && motion.animate(ENTER.popover))
        }}
      >
        <Motion origin="top" $={(self) => (motion = self)}>
          {/* one glass surface for every page: the Control Center and its Wi-Fi / Bluetooth /
              Audio panels. Cards, tiles and split buttons are platters; toggles and rows are
              highlights (styles/_quicksettings.scss › Liquid Glass) */}
          <GlassSurface mode="regular" itemRadius={16} platters={CC_PLATTERS}>
            <Gtk.Stack
              visibleChildName={page}
              hhomogeneous={false}
              vhomogeneous={false}
              transitionType={Gtk.StackTransitionType.NONE}
            >
              <box $type="named" name="cc" class="cc" orientation={Gtk.Orientation.VERTICAL} spacing={12}>
                <Header />
                <Pair />
                <Tiles />
                <Sliders />
                <MediaMini />
                <Stats />
                <ThemeMode />
                <Footer />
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
          </GlassSurface>
        </Motion>
      </popover>
    </menubutton>
  )
}
