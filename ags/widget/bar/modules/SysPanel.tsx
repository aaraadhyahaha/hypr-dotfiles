import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { Gtk } from "ags/gtk4"
import { createState } from "ags"
import Pango from "gi://Pango"
import { read, zones } from "../../../service/system"
import {
  cpuName,
  cpuSample,
  cpuUsage,
  fmtBytes,
  memUsage,
  procStat,
  sparkHeights,
  tempFraction,
  topProcs,
  type CpuSample,
  type Proc,
} from "../../../service/systemModel"
import { Gauge, ModulePopover, cells } from "../../common/modules"
import { bars, canvas } from "../../desktop/widgets/draw"
import { GAP } from "../quicksettings/cc"

const BARS = 24
const H = 72 // history height, px
const SPAN = 0.1
const FLOOR = 0.1
const GiB = 1024 ** 3

const model = cpuName(read("/proc/cpuinfo").match(/^model name\s*:\s*(.+)$/m)?.[1] ?? "")

const [cpuText, setCpuText] = createState("--")
const [mem, setMem] = createState({ frac: 0, text: "" })
const [temp, setTemp] = createState({ frac: 0, text: "" })
const [disk, setDisk] = createState({ frac: 0, text: "", free: "" })
const [procs, setProcs] = createState<Proc[]>([])
const [heights, setHeights] = createState<number[]>(new Array(BARS).fill(0))

const kb = (info: string, key: string) => Number(info.match(new RegExp(`^${key}:\\s+(\\d+)`, "m"))?.[1] ?? 0)

function sampleMem() {
  const info = read("/proc/meminfo")
  const total = kb(info, "MemTotal") * 1024
  const used = total - kb(info, "MemAvailable") * 1024
  setMem({ frac: memUsage(info), text: `${(used / GiB).toFixed(1)} of ${Math.round(total / GiB)} GB` })
}

function sampleTemp() {
  const f = tempFraction(zones.map(read))
  setTemp({ frac: Math.min(1, f), text: `${Math.round(f * 100)} °C` })
}

function sampleDisk() {
  try {
    const info = Gio.File.new_for_path("/").query_filesystem_info("filesystem::size,filesystem::used", null)
    const size = info.get_attribute_uint64("filesystem::size")
    const used = info.get_attribute_uint64("filesystem::used")
    setDisk({ frac: size ? used / size : 0, text: `${Math.round(used / GiB)} of ${Math.round(size / GiB)} GB`, free: `${Math.round((size - used) / GiB)} GB free` })
  } catch {
    setDisk({ frac: 0, text: "", free: "" })
  }
}

let prevTicks = new Map<number, number>()
let prevProcTotal = 0
function sampleProcs(total: number) {
  const cur: Parameters<typeof topProcs>[1] = []
  try {
    const dir = GLib.Dir.open("/proc", 0)
    let n: string | null
    while ((n = dir.read_name())) {
      if (!/^\d+$/.test(n)) continue
      const p = procStat(read(`/proc/${n}/stat`))
      if (p) cur.push({ pid: Number(n), ...p })
    }
  } catch {}
  if (prevProcTotal) setProcs(topProcs(prevTicks, cur, total - prevProcTotal, 3))
  prevTicks = new Map(cur.map((p) => [p.pid, p.ticks]))
  prevProcTotal = total
}

// polls only while the popover is open: CPU every second, the rest every other tick
let source = 0
let tick = 0
let last: CpuSample = { total: 0, idle: 0 }
let history: number[] | null = null

function step() {
  const next = cpuSample(read("/proc/stat"))
  const v = Math.min(1, Math.max(0, cpuUsage(last, next)))
  const first = last.total === 0
  last = next
  if (!first) {
    history ??= new Array(BARS).fill(v) // first reading: a flat line at that value
    history.push(v)
    history.shift()
    setHeights(sparkHeights(history, H, SPAN, FLOOR))
    setCpuText(`${Math.round(v * 100)}%`)
  }
  if (tick % 2 === 0) {
    sampleMem()
    sampleTemp()
    sampleProcs(next.total)
  }
  if (tick % 30 === 0) sampleDisk()
  tick++
  return GLib.SOURCE_CONTINUE
}

function start() {
  if (source) return
  tick = 0
  history = null
  step()
  source = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, step)
}

function stop() {
  if (source) GLib.source_remove(source)
  source = 0
}

function History() {
  const self = canvas("", (s, w, h, c) => bars(s, w, h, heights.get(), H, c, 2), {
    contentWidth: 142,
    contentHeight: H,
    hexpand: false,
    vexpand: false,
    valign: Gtk.Align.CENTER,
  })
  heights.subscribe(() => self.queue_draw())
  return self
}

// system popover (SysMini.tsx): CPU and its history · memory, temperature, disk · top processes
export default function SysPanel() {
  return (
    <ModulePopover class="sys" height={460} onVisible={(v) => (v ? start() : stop())}>
      <box class="cc-mod cc-card" heightRequest={cells(2)}>
        <box orientation={Gtk.Orientation.VERTICAL} hexpand>
          <label class="cc-title" xalign={0} label="CPU" />
          <label class="cc-big" xalign={0} label={cpuText} />
          <label class="cc-sub" xalign={0} maxWidthChars={18} ellipsize={Pango.EllipsizeMode.END} visible={!!model} label={model} />
        </box>
        <History />
      </box>
      <box spacing={GAP}>
        <Gauge icon="memory_alt" title="Memory" sub={mem.as((m) => m.text)} frac={() => mem.get().frac} on={mem} />
        <Gauge
          icon="thermostat"
          title="Temperature"
          sub={temp.as((t) => t.text)}
          frac={() => temp.get().frac}
          on={temp}
          hot={temp.as((t) => t.frac >= 0.8)}
        />
      </box>
      <Gauge
        icon="hard_drive"
        title="Disk"
        sub={disk.as((d) => d.text)}
        frac={() => disk.get().frac}
        on={disk}
        hot={disk.as((d) => d.frac > 0.9)}
        width={4}
      >
        <label class="cc-sub sys-free" label={disk.as((d) => d.free)} />
      </Gauge>
      <box class="cc-mod cc-card" orientation={Gtk.Orientation.VERTICAL} spacing={8}>
        <label class="cc-title" xalign={0} label="Top Processes" />
        {/* the first sample has nothing to compare with: the rows keep their place, so nothing resizes */}
        {[0, 1, 2].map((i) => (
          <box>
            <label
              class="sys-proc"
              hexpand
              xalign={0}
              ellipsize={Pango.EllipsizeMode.END}
              label={procs.as((l) => l[i]?.name ?? "–")}
            />
            <label
              class="cc-sub"
              widthRequest={48}
              xalign={1}
              label={procs.as((l) => (l[i] ? `${(l[i].cpu * 100).toFixed(1)}%` : ""))}
            />
            <label class="cc-sub" widthRequest={64} xalign={1} label={procs.as((l) => (l[i] ? fmtBytes(l[i].rss) : ""))} />
          </box>
        ))}
      </box>
    </ModulePopover>
  )
}
