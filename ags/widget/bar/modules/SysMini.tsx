import { cpu, ramGb } from "../../../service/system"
import { barPercent } from "../../../service/systemModel"
import Icon from "../../common/Icon"
import SysPanel from "./SysPanel"
import { contextMenu } from "../common/barMenu"
import { run } from "../quicksettings/cc"

// CPU and RAM readout; opens the System stats popover
export default function SysMini() {
  return (
    <menubutton
      class="sysmini"
      $={contextMenu(() => [
        { icon: "memory", text: "Open System Monitor", act: () => run(["sh", "-c", "setsid kitty btop >/dev/null 2>&1 &"]) },
      ])}
    >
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
      <SysPanel />
    </menubutton>
  )
}
