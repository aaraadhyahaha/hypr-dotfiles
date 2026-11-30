import { Gtk } from "ags/gtk4"
import { cpu, ramGb } from "../../../service/system"
import { barPercent } from "../../../service/systemModel"
import Icon from "../../common/Icon"
import { Motion, ENTER, onShow } from "../../common/motion"
import SysPanel, { start, stop } from "./SysPanel"
import GlassSurface from "../../common/GlassSurface"

// CPU and RAM readout; opens the System stats popover
export default function SysMini() {
  let motion: Motion

  return (
    <menubutton class="sysmini">
      <box spacing={14}>
        <box spacing={6}>
          <Icon name="memory" />
          <label useMarkup label={cpu.as(barPercent)} />
        </box>
        <box spacing={6}>
          <Icon name="memory_alt" />
          <label label={ramGb} />
        </box>
      </box>
      <popover
        class="qs-pop"
        hasArrow={false}
        $={(self: Gtk.Popover) => {
          onShow(self, motion, ENTER.popover)
          self.connect("show", start)
          self.connect("hide", stop)
        }}
      >
        <Motion origin="top" $={(self) => (motion = self)}>
          <GlassSurface mode="regular">
            <SysPanel />
          </GlassSurface>
        </Motion>
      </popover>
    </menubutton>
  )
}
