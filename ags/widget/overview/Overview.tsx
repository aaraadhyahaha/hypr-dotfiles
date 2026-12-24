import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { createBinding, createComputed, createState, For, Accessor } from "ags"
import { execAsync } from "ags/process"
import { timeout, type Timer } from "ags/time"
import { Motion, ENTER } from "../common/motion"
import GlassSurface from "../common/GlassSurface"
import { appIcon } from "../common/appIcon"
import Icon from "../common/Icon"
import Gio from "gi://Gio"
import Hyprland from "gi://AstalHyprland"
import Pango from "gi://Pango"
import { type NavKey, type Sel, fitWidth, hoverSel, initialSel, pointerMoved, reconcile, shownIds, step } from "./nav"
import { hyprDispatch } from "../../service/hypr"
import { addr, captureStillValid, captureTargets, mergeShots, parseClients, type WinInfo } from "./shots"

const hypr = Hyprland.get_default()
const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor

// Edit to taste: a workspace without a name shows its number alone.
const NAMES: Record<number, string> = { 1: "Code", 2: "Web", 3: "Music", 4: "Files" }

// Which workspaces are shown, read as the overview opens (no card moves while it is open).
const [ids, setIds] = createState<number[]>(shownIds([]))
const SIDE = 24 // px kept free at the screen's sides
const [room, setRoom] = createState(1280 - 2 * SIDE) // px across for a row
const WS_W = 210
const WS_H = 118
const WS_EXTRA = 36 // a card's margin, border and padding (_overview.scss .ws)
const WIN_EXTRA = 42 // a preview's margins and border (.win, .win-body)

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
const previewId = createComputed([ids, sel], (all: number[], s: Sel) => all[s.ws] ?? all[0])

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

const GENERIC_APP = new Gio.ThemedIcon({ name: "application-x-executable" })

// Preview size that fits the window's aspect ratio inside the max box.
function fit(g: WinInfo | undefined, maxW: number): { w: number; h: number } {
  if (!g || g.w <= 0 || g.h <= 0)
    return { w: maxW, h: Math.round((maxW * 10) / 16) }
  const s = Math.min(maxW / g.w, PREVIEW_MAX_H / g.h)
  return { w: Math.max(Math.min(160, maxW), Math.round(g.w * s)), h: Math.max(100, Math.round(g.h * s)) }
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
  const width = hypr.focusedMonitor ? hypr.focusedMonitor.width / hypr.focusedMonitor.scale : 1280
  setRoom(width - 2 * SIDE)
  const next = shownIds(hypr.workspaces.map((w) => w.id))
  if (next.join() !== ids.get().join()) setIds(next)
  setSel(initialSel(focused.get()?.id, next))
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
    setSel(step(sel.get(), nav, ids.get().length, list.length))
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
        focusWorkspace(previewId.get())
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

function WorkspaceCard({ id, index }: { id: number; index: Accessor<number> }) {
  const width = createComputed([ids, room], (all: number[], r: number) => fitWidth(all.length, r, WS_EXTRA, WS_W, 80))
  const name = NAMES[id] ?? (hypr.get_workspace(id)?.name === "desk" ? "Desk" : "")
  const cls = createComputed(
    [focused, sel],
    (w: Hyprland.Workspace, s: Sel) =>
      // "selected" is the glass's travelling droplet (shared with the window row)
      ["ws", w?.id === id ? "active" : "", s.row === "ws" && s.ws === index.get() ? "sel selected" : ""]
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
      widthRequest={width.as((w) => w + 20)}
      heightRequest={width.as((w) => Math.round((w * WS_H) / WS_W) + 20)}
    >
      {/* hovering a workspace previews its windows, same as arrowing onto it */}
      <Gtk.EventControllerMotion
        onEnter={() => setSel((s) => hoverSel(s, index.get(), hoverArmed))}
        onMotion={() => setSel((s) => hoverSel(s, index.get(), hoverArmed))}
      />
      <label xalign={0} yalign={0} label={name ? `${id} · ${name}` : `${id}`} ellipsize={Pango.EllipsizeMode.END} />
    </button>
  )
}

function WindowCard({ client, index }: { client: Hyprland.Client; index: Accessor<number> }) {
  const a = addr(client.address)
  const title = createBinding(client, "title")
  const appClass = createBinding(client, "class")
  const shot = shots((s) => s[a])
  const size = createComputed([infos, windows, room], (m: Record<string, WinInfo>, all: Hyprland.Client[], r: number) =>
    fit(m[a], fitWidth(all.length, r, WIN_EXTRA, PREVIEW_MAX_W, 80)))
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
          <Icon name="close" />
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
            gicon={appClass((c) => appIcon(c) ?? GENERIC_APP)}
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
              <For each={ids}>{(id: number, index) => <WorkspaceCard id={id} index={index} />}</For>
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