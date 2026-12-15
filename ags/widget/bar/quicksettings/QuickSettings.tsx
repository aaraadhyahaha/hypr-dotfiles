import GLib from "gi://GLib"
import { Gtk } from "ags/gtk4"
import AstalNetwork from "gi://AstalNetwork?version=0.1"
import AstalBluetooth from "gi://AstalBluetooth?version=0.1"
import AstalWp from "gi://AstalWp?version=0.1"
import { Motion, ENTER, MOTION } from "../../common/motion"
import {
  open, setOpen, setPopover, pillNight, page, setPage, glassMode, pickGlassMode, GAP, CARD_RADIUS,
} from "./cc"
import Icon from "../../common/Icon"
import { wifiIcon, btIcon, volumeIcon } from "../../common/icons"
import Sliders from "./Sliders"
import MediaMini from "./MediaMini"
import { Wifi, Bluetooth, Dnd, NightLight, DarkMode, Actions } from "./Modules"
import WifiPanel from "./WifiPanel"
import BluetoothPanel from "./BluetoothPanel"
import AudioPanel from "./AudioPanel"
import { bloomEnter, bloomFrame } from "../../common/bloom"
import GlassSurface from "../../common/GlassSurface"
import { glassAvailable } from "../glass/lib"

// CSS class → corner radius of each glass module. A surface holds at most 8, so the grid is two.
const TOP_SHAPES = {
  "cc-capsule": 999,
  "cc-media": CARD_RADIUS,
  "cc-round": 999,
  "cc-slider": CARD_RADIUS,
}
const ACTION_SHAPES = { "cc-round": 999 }
const PANEL_RADIUS = 32
// modules and panels sit at their area's edges, so a drop shadow would be cut off flat: no
// shadow, and no merging across the grid's gaps
const MODULE_PARAMS = { merge: 0, shadow: 0 }
// ink per module, white at 4.5:1 on the mean backdrop and 3:1 on its brightest tenth (dark ink
// at 4.5:1): the CC floats with no panel, so it dims more than other glass (PRINCIPLES Precedents)
const FLOOR = { worst: 4.5, lightWorst: 3, maxDim: 0.85 }
// large glass (the media card, the panels): its mean says little about what is under one line of
// text, so white keeps 4.5:1 on the brightest tenth too: 6, since a sub line is drawn at 82%
const LARGE_FLOOR = { ...FLOOR, lightWorst: 6 }
const SHAPE_FLOOR = { "cc-media": LARGE_FLOOR }

// The modules' glyphs stay hidden (`glass-pending`) for the few frames it takes to judge their ink.
// Hold glass and glyphs back together until then, so the glass never shows empty, and enter as one.
function enterWhenInked(pop: Gtk.Popover, motion: Motion) {
  let fallback = 0
  const stopWaiting = () => {
    if (fallback) GLib.source_remove(fallback)
    fallback = 0
  }
  const walk = (w: Gtk.Widget) => {
    if (w.has_css_class("glass-shape"))
      w.connect("notify::css-classes", () => {
        if (!fallback || w.has_css_class("glass-pending")) return
        stopWaiting()
        motion.animate(ENTER.glass)
      })
    for (let c = w.get_first_child(); c; c = c.get_next_sibling()) walk(c)
  }
  walk(motion)
  pop.connect("notify::visible", () => {
    stopWaiting()
    if (!pop.visible) return
    motion.stop()
    motion.set(ENTER.glass.from)
    // never stay invisible if no shape reports
    fallback = GLib.timeout_add(GLib.PRIORITY_DEFAULT, MOTION.enter, () => {
      fallback = 0
      motion.animate(ENTER.glass)
      return GLib.SOURCE_REMOVE
    })
  })
}

// Realizing a glass area creates its GL context and compiles its shader: 80-190ms of blocked main
// loop, which used to land on the first click that opened the Control Center or a panel. Do it
// ahead of time, once the bar is up: one area per step, so no single stall adds up.
const WARM_STEP = 1000 // ms between areas (not a motion duration)
function warmGlass(pop: Gtk.Popover) {
  let timer = 0
  const stop = () => {
    if (timer) GLib.source_remove(timer)
    timer = 0
  }
  pop.connect("destroy", stop)
  const start = () => {
    if (timer) return
    const areas: Gtk.Widget[] = []
    const walk = (w: Gtk.Widget) => {
      // GlassSurface: the area is the overlay's first child
      if (w.has_css_class("glass-surface")) areas.push(w.get_first_child()!)
      else for (let c = w.get_first_child(); c; c = c.get_next_sibling()) walk(c)
    }
    walk(pop)
    timer = GLib.timeout_add(GLib.PRIORITY_LOW, WARM_STEP, () => {
      const area = areas.shift()
      if (area && pop.get_parent()?.get_realized()) {
        area.realize()
        return GLib.SOURCE_CONTINUE
      }
      timer = 0
      return GLib.SOURCE_REMOVE
    })
  }
  // JSX builds the popover before its button: warm up once that button is on screen
  const id = pop.connect("notify::parent", () => {
    pop.disconnect(id)
    pop.get_parent()?.connect("map", start)
  })
}

// bar pill (night light · wifi · bluetooth · volume; scroll = volume, middle-click = mute)
// and the Control Center popover, which also hosts the Wi-Fi / Bluetooth / Audio panels
export default function QuickSettings() {
  const wifi = AstalNetwork.get_default().wifi
  const bt = AstalBluetooth.get_default()
  const speaker = AstalWp.get_default()!.audio.defaultSpeaker
  let motion: Motion
  // live Liquid Glass: modules float with no panel behind them, and each panel is one shape
  const glass = glassAvailable()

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
          self.connect("notify::visible", () => {
            setOpen(self.visible)
            if (!self.visible) setPage("cc")
          })
          if (glass) {
            bloomFrame(self, motion)
            // runs before the first frame is drawn
            self.connect("show", pickGlassMode)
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
              class={glass ? "bloom large cc cc-live" : "bloom large cc"}
              orientation={Gtk.Orientation.VERTICAL}
              spacing={GAP}
            >
              <GlassSurface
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
                <box orientation={Gtk.Orientation.VERTICAL} spacing={GAP}>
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
                </box>
              </GlassSurface>
              <GlassSurface
                mode={glassMode}
                shapes={ACTION_SHAPES}
                radius={999}
                rim
                params={MODULE_PARAMS}
                tintSpec={FLOOR}
                snapIn
                class="cc-glass"
              >
                <Actions />
              </GlassSurface>
            </box>
            <box $type="named" name="wifi">
              <GlassSurface mode={glassMode} radius={PANEL_RADIUS} rim snapIn params={MODULE_PARAMS} tintSpec={LARGE_FLOOR}>
                <WifiPanel />
              </GlassSurface>
            </box>
            <box $type="named" name="bt">
              <GlassSurface mode={glassMode} radius={PANEL_RADIUS} rim snapIn params={MODULE_PARAMS} tintSpec={LARGE_FLOOR}>
                <BluetoothPanel />
              </GlassSurface>
            </box>
            <box $type="named" name="audio">
              <GlassSurface mode={glassMode} radius={PANEL_RADIUS} rim snapIn params={MODULE_PARAMS} tintSpec={LARGE_FLOOR}>
                <AudioPanel />
              </GlassSurface>
            </box>
          </Gtk.Stack>
        </Motion>
      </popover>
    </menubutton>
  )
}
