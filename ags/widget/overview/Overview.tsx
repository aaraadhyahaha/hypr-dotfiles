import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { createBinding, createComputed, createState, For, Accessor } from "ags"
import { execAsync } from "ags/process"
import { timeout, type Timer } from "ags/time"
import { Motion, ENTER } from "../common/motion"
import GlassSurface from "../common/GlassSurface"
import Gio from "gi://Gio"
import Hyprland from "gi://AstalHyprland"
import Pango from "gi://Pango"
import { type NavKey, type Sel, hoverSel, initialSel, pointerMoved, reconcile, step } from "./nav"
import { hyprDispatch } from "../../service/hypr"
import { addr, captureStillValid, captureTargets, mergeShots, parseClients, type WinInfo } from "./shots"

const hypr = Hyprland.get_default()
const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor

// Edit to taste. Ids must match your Hyprland workspaces.
const WORKSPACES = [
  { id: 1, name: "Code" },
  { id: 2, name: "Web" },
  { id: 3, name: "Music" },
  { id: 4, name: "Files" },
]

// Each window preview is scaled to fit inside this box, keeping the window's own
// aspect ratio, so cards have no empty bars around the screenshot.
const PREVIEW_MAX_W = 460
const PREVIEW_MAX_H = 300
const SHOT_DIR = "/tmp/ags-overview"
// After a workspace switch, wait out Hyprland's slide animation (speed 6) before capturing.
const CAPTURE_DELAY_MS = 800

// Glass (step 17): the old cards' fills become static nested glass ($radius-md / $radius-lg)
const OVERVIEW_PLATTERS = {
  ws: { tint: "ink" as const, radius: 12 },
  win: { tint: "ink" as const, radius: 16 },
}

// ---------- hyprland helpers ----------

const focusWorkspace = (id: number) =>
  hyprDispatch(`hl.dsp.focus({ workspace = "${id}" })`, ["workspace", String(id)])

const focusWindow = (c: Hyprland.Client) =>
  hyprDispatch(`hl.dsp.focus({ window = "address:${addr(c.address)}" })`, [
    "focuswindow",
    `address:${addr(c.address)}`,
  ])

const closeWindow = (c: Hyprland.Client) =>
  hyprDispatch(`hl.dsp.window.close({ window = "address:${addr(c.address)}" })`, [
    "closewindow",
    `address:${addr(c.address)}`,
  ])

// ---------- data ----------

const clients = createBinding(hypr, "clients")
const focused = createBinding(hypr, "focusedWorkspace")

// Keyboard selection: which row is active and which item inside each row (see nav.ts).
const [sel, setSel] = createState<Sel>({ row: "ws", ws: 0, win: 0 })

// The selected workspace is the one being previewed.
const previewId = sel((s) => WORKSPACES[s.ws].id)

// Windows on the previewed workspace, recomputed on any client/selection change.
const windows = createComputed(
  [clients, previewId],
  (cs: Hyprland.Client[], id: number) => cs.filter((c) => c.workspace?.id === id),
)

// A window closing under the selection must not leave it pointing at nothing.
windows.subscribe(() => setSel((s) => reconcile(s, windows.get().length)))

// Window info (from hyprctl) and cached screenshots, both keyed by window address.
// Shots persist between openings: other workspaces show their last captured state.
const [infos, setInfos] = createState<Record<string, WinInfo>>({})
const [shots, setShots] = createState<Record<string, string>>({})

// ---------- helpers ----------

let motion: Motion
let opening = false

function close() {
  const win = app.get_window("overview")
  if (win?.visible) win.visible = false // instant; Hyprland fades the last frame out
}

export async function toggleOverview() {
  const win = app.get_window("overview")
  if (!win || opening) return
  if (win.visible) return close()
  // capture before mapping: the overlay must not land in the shot, nor pop in after it
  opening = true
  const fid = focused.get()?.id
  if (fid !== undefined) await captureWorkspace(fid)
  opening = false
  win.visible = true
}

// Use the window class as icon name only if the theme has it, else a generic icon.
function iconFor(cls: string): string {
  const display = Gdk.Display.get_default()
  const name = cls.toLowerCase()
  if (display && Gtk.IconTheme.get_for_display(display).has_icon(name)) return name
  return "application-x-executable"
}

// Preview size that fits the window's aspect ratio inside the max box.
function fit(g?: WinInfo): { w: number; h: number } {
  if (!g || g.w <= 0 || g.h <= 0)
    return { w: PREVIEW_MAX_W, h: Math.round((PREVIEW_MAX_W * 10) / 16) }
  const s = Math.min(PREVIEW_MAX_W / g.w, PREVIEW_MAX_H / g.h)
  return { w: Math.max(160, Math.round(g.w * s)), h: Math.max(100, Math.round(g.h * s)) }
}

// Screenshot the windows of workspace `wsId` that are on screen right now (grim can only
// see the screen; Hyprland doesn't render hidden workspaces) and fold them into the cache.
// Bumped on every workspace switch, so a capture can tell it was overtaken by one.
let switchGen = 0

async function runCapture(wsId: number) {
  const gen = switchGen
  let list: WinInfo[] = []
  try {
    list = parseClients(await execAsync(["hyprctl", "clients", "-j"]))
  } catch {}
  setInfos(Object.fromEntries(list.map((i) => [i.address, i])))

  const stamp = Date.now() // new filename each time so GTK never shows a cached image
  const fresh: Record<string, string> = {}
  await Promise.all(
    captureTargets(list, wsId).map(async (i) => {
      const path = `${SHOT_DIR}/${i.address}-${stamp}.png`
      try {
        await execAsync(["grim", "-g", `${i.x},${i.y} ${i.w}x${i.h}`, path])
        fresh[i.address] = path
      } catch {
        // grim missing or capture failed: the card falls back to the app icon
      }
    }),
  )

  // switched away mid-capture: these pixels belong to another workspace, discard them
  if (!captureStillValid(gen, switchGen, focused.get()?.id, wsId)) {
    const junk = Object.values(fresh)
    if (junk.length > 0) execAsync(["rm", "-f", ...junk]).catch(() => {})
    for (const a of Object.keys(fresh)) delete fresh[a]
  }

  const merged = mergeShots(shots.get(), fresh, new Set(list.map((i) => i.address)))
  setShots(merged.shots)
  if (merged.stale.length > 0) execAsync(["rm", "-f", ...merged.stale]).catch(() => {})
}

// Captures run one at a time, so two merges never race on the same cache.
let queue: Promise<void> = Promise.resolve()
function captureWorkspace(wsId: number): Promise<void> {
  queue = queue.then(() => runCapture(wsId)).catch(() => {})
  return queue
}

// Pointer state for hover-to-preview: hover only counts once the pointer has really moved
// since opening (see hoverSel in nav.ts).
let hoverArmed = false
let pointerOrigin: [number, number] | null = null

function trackPointer(x: number, y: number) {
  if (hoverArmed) return
  if (!pointerOrigin) pointerOrigin = [x, y]
  else if (pointerMoved(pointerOrigin, x, y)) hoverArmed = true
}

function onShow() {
  hoverArmed = false
  pointerOrigin = null
  setSel(initialSel(focused.get()?.id, WORKSPACES.map((w) => w.id)))
  motion.animate(ENTER.zoom)
}

const NAV_KEYS: Record<number, NavKey> = {
  [Gdk.KEY_Left]: "left",
  [Gdk.KEY_Right]: "right",
  [Gdk.KEY_Up]: "up",
  [Gdk.KEY_Down]: "down",
  [Gdk.KEY_Tab]: "tab",
}

function onKey(keyval: number): boolean {
  const list = windows.get()
  const nav = NAV_KEYS[keyval]
  if (nav) {
    setSel(step(sel.get(), nav, WORKSPACES.length, list.length))
    return true
  }

  switch (keyval) {
    case Gdk.KEY_Escape:
      close()
      return true
    case Gdk.KEY_Return:
    case Gdk.KEY_KP_Enter: {
      const s = sel.get()
      if (s.row === "ws") {
        focusWorkspace(WORKSPACES[s.ws].id)
      } else {
        const c = list[s.win]
        if (c) focusWindow(c)
      }
      close()
      return true
    }
  }
  return false
}

// ---------- widgets ----------

function WorkspaceCard({ id, name, index }: { id: number; name: string; index: number }) {
  const cls = createComputed(
    [focused, sel],
    (w: Hyprland.Workspace, s: Sel) =>
      // "selected" is the glass's travelling droplet (shared with the window row)
      ["ws", w?.id === id ? "active" : "", s.row === "ws" && s.ws === index ? "sel selected" : ""]
        .filter(Boolean)
        .join(" "),
  )

  return (
    <button
      class={cls}
      onClicked={() => {
        focusWorkspace(id)
        close()
      }}
    >
      {/* hovering a workspace previews its windows, same as arrowing onto it */}
      <Gtk.EventControllerMotion
        onEnter={() => setSel((s) => hoverSel(s, index, hoverArmed))}
        onMotion={() => setSel((s) => hoverSel(s, index, hoverArmed))}
      />
      <label xalign={0} yalign={0} label={`${id} · ${name}`} />
    </button>
  )
}

function WindowCard({ client, index }: { client: Hyprland.Client; index: Accessor<number> }) {
  const a = addr(client.address)
  const title = createBinding(client, "title")
  const appClass = createBinding(client, "class")
  const shot = shots((s) => s[a])
  const size = infos((m) => fit(m[a]))
  const cls = createComputed(
    [sel, index],
    (s: Sel, ix: number) => (s.row === "win" && s.win === ix ? "win sel" : "win"),
  )
  // under glass the selection is the droplet framing the preview (win-body), not a ring
  const bodyCls = createComputed(
    [sel, index],
    (s: Sel, ix: number) => (s.row === "win" && s.win === ix ? "win-body selected" : "win-body"),
  )

  return (
    <box
      class={cls}
      orientation={Gtk.Orientation.VERTICAL}
      valign={Gtk.Align.START}
      overflow={Gtk.Overflow.HIDDEN}
      widthRequest={size((s) => s.w)}
    >
      <box class="win-head">
        {/* maxWidthChars=1 + hexpand: the title takes the card's width and gets
            ellipsized, instead of stretching the card to fit a long title */}
        <label
          hexpand
          xalign={0}
          maxWidthChars={1}
          ellipsize={Pango.EllipsizeMode.END}
          label={title((t) => t || client.class)}
        />
        {/* solid: its red hover is a danger cue, not a glass highlight */}
        <button class="win-close glass-solid" onClicked={() => closeWindow(client)}>
          <label label="✕" />
        </button>
      </box>
      <button
        class={bodyCls}
        onClicked={() => {
          focusWindow(client)
          close()
        }}
      >
        {/* children of type "overlay" don't affect the size, so a big screenshot can't stretch the card */}
        <overlay widthRequest={size((s) => s.w)} heightRequest={size((s) => s.h)}>
          <Gtk.Picture
            $type="overlay"
            visible={shot((p) => !!p)}
            // null while there is no screenshot (the picture is hidden then); the
            // prop's type just doesn't admit null, hence the cast
            file={
              shot((p) => (p ? Gio.File.new_for_path(p) : null)) as unknown as Accessor<Gio.File>
            }
            contentFit={Gtk.ContentFit.FILL}
          />
          <image
            $type="overlay"
            visible={shot((p) => !p)}
            pixelSize={64}
            iconName={appClass((c) => iconFor(c))}
          />
        </overlay>
      </button>
    </box>
  )
}

// Refresh the cache for whichever workspace you are on, once it has settled, so the
// overview can preview workspaces you are not on. Skipped while the overview is open.
let pending: Timer | null = null
function scheduleCapture() {
  pending?.cancel()
  pending = timeout(CAPTURE_DELAY_MS, () => {
    pending = null
    const id = focused.get()?.id
    if (id !== undefined && !app.get_window("overview")?.visible) captureWorkspace(id)
  })
}

export default function Overview() {
  // start each session with an empty cache, then fill it for the current workspace
  execAsync(["bash", "-c", `rm -rf ${SHOT_DIR} && mkdir -p ${SHOT_DIR}`])
    .catch(() => {})
    .then(scheduleCapture)
  focused.subscribe(() => {
    switchGen++
    scheduleCapture()
  })

  // namespace "overview" is what the Hyprland blur layerrule matches
  return (
    <window
      name="overview"
      namespace="overview"
      class="Overview"
      application={app}
      visible={false}
      layer={Astal.Layer.OVERLAY}
      exclusivity={Astal.Exclusivity.IGNORE}
      keymode={Astal.Keymode.EXCLUSIVE}
      anchor={TOP | BOTTOM | LEFT | RIGHT}
      $={(self) => {
        // Capture phase: we see arrow keys before the focused button can use them.
        const keys = new Gtk.EventControllerKey()
        keys.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
        keys.connect("key-pressed", (_ctrl, keyval) => onKey(keyval))
        self.add_controller(keys)

        // Window-wide pointer tracking arms hover-to-preview (capture phase: runs before the cards').
        const pointer = new Gtk.EventControllerMotion()
        pointer.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
        pointer.connect("enter", (_c, x, y) => trackPointer(x, y))
        pointer.connect("motion", (_c, x, y) => trackPointer(x, y))
        self.add_controller(pointer)

        // Reset selection and play the entry every time the overview opens.
        self.connect("notify::visible", () => {
          if (self.visible) onShow()
        })
      }}
    >
      <Motion $={(self) => (motion = self)}>
        {/* regular glass, full screen: the cards are platters and the selection is one droplet
            sliding between them; the previews sit above the glass, untinted */}
        <GlassSurface
          mode="regular"
          radius={0}
          itemRadius={12}
          platters={OVERVIEW_PLATTERS}
          snapIn
        >
          {/* fills the screen so a click on empty space closes the overview */}
          <box
            class="content"
            orientation={Gtk.Orientation.VERTICAL}
            $={(self) => {
              const click = new Gtk.GestureClick()
              click.connect("pressed", () => close())
              self.add_controller(click)
            }}
          >
            <box class="ws-strip" halign={Gtk.Align.CENTER}>
              {WORKSPACES.map((w, i) => (
                <WorkspaceCard id={w.id} name={w.name} index={i} />
              ))}
            </box>
            <box class="win-row" halign={Gtk.Align.CENTER} valign={Gtk.Align.START}>
              <For each={windows}>
                {(client, index) => <WindowCard client={client} index={index} />}
              </For>
              <label class="win-empty" label="No windows" visible={windows((l) => l.length === 0)} />
            </box>
          </box>
        </GlassSurface>
      </Motion>
    </window>
  )
}