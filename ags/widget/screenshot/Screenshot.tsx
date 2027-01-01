import app from "ags/gtk4/app"
import { Astal, Gtk, Gdk } from "ags/gtk4"
import { timeout } from "ags/time"
import { Motion, ENTER, LEAVE } from "../common/motion"
import { execAsync } from "ags/process"
import GLib from "gi://GLib"
import GdkPixbuf from "gi://GdkPixbuf"
import GObject from "gi://GObject"
import Graphene from "gi://Graphene"
import Gsk from "gi://Gsk"
import Pango from "gi://Pango"
import { recording, stopRecording } from "../../service/recorder"
import { capture as captureShot, mode, setMode } from "./Toolbar"
import {
    type Client, type Hit, type Mode, type Rect,
    CURSOR, armLength, captured, defaultRect, dragRect, frameBox, geometry, hitTest, physicalCrop,
    stroke, windowAt,
} from "./model"

const HOME = GLib.get_home_dir()
const DIR = `${HOME}/Pictures/Screenshots`
const stamp = () => GLib.DateTime.new_now_local().format("%Y%m%d_%H%M%S")!
// an annotation tool for the toast's Edit, if one is installed; else it offers Open
const EDITOR = GLib.find_program_in_path("satty")
    ? ["satty", "--filename"]
    : GLib.find_program_in_path("swappy")
        ? ["swappy", "-f"]
        : null
const MAGICK = GLib.find_program_in_path("magick")

// grim -g resamples on a fractional scale (blurry), so a region is cut from a 1:1 capture of
// its output instead. Falls back to grim -g when it spans outputs or magick is missing.
async function grab(file: string, geometry?: string) {
    if (!geometry) return execAsync(["grim", file])
    const crop = MAGICK ? physicalCrop(geometry, JSON.parse(await execAsync(["hyprctl", "monitors", "-j"]))) : null
    if (!crop) return execAsync(["grim", "-g", geometry, file])
    const { output, scale, x, y, w, h } = crop
    return execAsync([
        "sh", "-c",
        'set -o pipefail; grim -o "$1" -s "$2" -t ppm - | magick ppm:- -crop "$3" +repage "$4"',
        "sh", output, String(scale), `${w}x${h}+${x}+${y}`, file,
    ])
}

let previewFn: (file: string) => void = () => { }
let shootFn: (geometry?: string) => void = () => { }
let openFn = () => { }
let closeFn = () => { }
let targetFn: () => string | null | undefined = () => null
export const screenshotFull = () => shootFn()
// grim's "x,y wxh" in global coordinates; none = every output
export const screenshotGeometry = (geometry?: string) => shootFn(geometry)
// the screenshot session: the dimmed overlay (`shot`) with the toolbar (`shotmenu`) on top.
// While a recording runs, opening stops it instead, so the overlay never ends up in the video.
export const openShot = () => openFn()
// hides both windows at once, so grim / wf-recorder never see them
export const closeShot = () => closeFn()
// what the session would capture: a geometry, undefined for every output, null for nothing
export const shotTarget = () => targetFn()
export const screenshotRegion = () => {
    if (app.get_window("shot")?.visible) return closeShot()
    setMode("region")
    openShot()
}

const rgba = (red: number, green: number, blue: number, alpha: number) =>
    new Gdk.RGBA({ red, green, blue, alpha })
const DIM = rgba(0, 0, 0, 0.4)
const INK = rgba(1, 1, 1, 1)
const SHADE = rgba(0, 0, 0, 0.45) // flanks the ink, so it shows on a white page
const PLATE = rgba(34 / 255, 34 / 255, 40 / 255, 0.86) // the menus' card, denser: nothing blurs behind it
const PLATE_EDGE = rgba(1, 1, 1, 0.2)
// Engraver's contrast: a fine rule all round, heavy strokes where it can be held
const RULE = 1.5
const HEAVY = 5
const ARM = 12 // a corner stroke along each side: hitTest's grab
const BAR = 22 // the mid-side handle
const WINDOW_GAP = 5 // clears a window's rounded corners: the rule passes outside the captured square

// The session's dim + selection, painted as GPU render nodes. A cairo DrawingArea
// rasterised a monitor-sized surface on the CPU every drag frame (and GJS held each one
// until GC), which stuttered under memory pressure.
const Selection = GObject.registerClass(
    { GTypeName: "AgsShotSelection" },
    class Selection extends Gtk.Widget {
        declare _mode: Mode
        declare _rect: Rect | null
        declare _handles: boolean
        declare _radius: number
        declare _size: Pango.Layout

        constructor() {
            super({ hexpand: true, vexpand: true })
            this._mode = "region"
            this._rect = null
            this._handles = false
            this._radius = 0
            this._size = this.create_pango_layout("")
            this._size.set_font_description(Pango.FontDescription.from_string("SF Pro Text Semi-Bold 12px"))
            const figures = Pango.AttrList.new()
            figures.insert(Pango.attr_font_features_new("tnum"))
            this._size.set_attributes(figures)
        }

        // region: the rect with its size (and mid handles); window: the hovered window and its
        // corner radius, null = none; screen: just an outline
        paint(mode: Mode, rect: Rect | null, handles = false, radius = 0) {
            this._mode = mode
            this._rect = rect
            this._handles = handles
            this._radius = radius
            this.queue_draw()
        }

        vfunc_snapshot(s: Gtk.Snapshot) {
            const w = this.get_width()
            const h = this.get_height()
            const screen = { x: 0, y: 0, w, h }
            const scale = this.get_native()?.get_surface()?.get_scale() ?? this.get_scale_factor()
            const box = ({ x, y, w: rw, h: rh }: Rect) => new Graphene.Rect().init(x, y, rw, rh)
            const rounded = (r: Rect, radius: number) => new Gsk.RoundedRect().init_from_rect(box(r), radius)
            const fill = (c: Gdk.RGBA, x: number, y: number, rw: number, rh: number) => {
                if (rw > 0 && rh > 0) s.append_color(c, box({ x, y, w: rw, h: rh }))
            }
            const round = (c: Gdk.RGBA, r: Rect, radius: number) => {
                s.push_rounded_clip(rounded(r, radius))
                s.append_color(c, box(r))
                s.pop()
            }
            const border = (c: Gdk.RGBA, r: Rect, radius: number, width: number) =>
                s.append_border(rounded(r, radius), [width, width, width, width], [c, c, c, c])

            const hair = 1 / scale
            const rule = stroke(RULE, scale)
            const heavy = stroke(HEAVY, scale)
            // everything is drawn outward from `r`, so no captured pixel is covered (except
            // against the screen's edge). radius is the shape's own, at `r`.
            const outline = (r: Rect, radius: number) => {
                const ring = (c: Gdk.RGBA, from: number, width: number) =>
                    border(c, frameBox(r, from + width, screen), radius && radius + from + width, width)
                ring(SHADE, 0, hair)
                ring(INK, hair, rule)
                ring(SHADE, hair + rule, hair)

                // the corners: the same ring, heavy, seen only near each corner
                const outer = frameBox(r, hair + heavy, screen)
                const corner = radius && radius + hair + heavy
                const reach = Math.max(corner, hair + heavy) // past the bend, then the arm
                const aw = reach + armLength(r.w, ARM)
                const ah = reach + armLength(r.h, ARM)
                for (const right of [false, true])
                    for (const bottom of [false, true]) {
                        s.push_clip(box({
                            x: right ? outer.x + outer.w - aw + hair : outer.x - hair,
                            y: bottom ? outer.y + outer.h - ah + hair : outer.y - hair,
                            w: aw, h: ah,
                        }))
                        ring(SHADE, hair + heavy, hair)
                        border(INK, outer, corner || 2, heavy)
                        s.pop()
                    }
            }

            if (this._mode === "screen") return outline(screen, 0)
            if (!this._rect) return fill(DIM, 0, 0, w, h)

            // the bright hole is exactly what gets captured
            const r = captured(this._rect, scale)
            const { x, y, w: rw, h: rh } = r
            fill(DIM, 0, 0, w, y)
            fill(DIM, 0, y + rh, w, h - y - rh)
            fill(DIM, 0, y, x, rh)
            fill(DIM, x + rw, y, w - x - rw, rh)
            if (this._mode === "window") {
                // a square window has nothing to clear
                if (!this._radius) return outline(r, 0)
                return outline(frameBox(r, WINDOW_GAP, screen), this._radius + WINDOW_GAP)
            }
            outline(r, 0)

            if (this._handles) {
                const out = frameBox(r, hair + heavy, screen)
                const bar = (b: Rect) => {
                    round(SHADE, frameBox(b, hair, screen), 2 + hair)
                    round(INK, b, 2)
                }
                // only where a side is long enough to keep them apart from the corners
                if (rw >= 3 * BAR) {
                    const left = x + (rw - BAR) / 2
                    bar({ x: left, y: out.y, w: BAR, h: heavy })
                    bar({ x: left, y: out.y + out.h - heavy, w: BAR, h: heavy })
                }
                if (rh >= 3 * BAR) {
                    const top = y + (rh - BAR) / 2
                    bar({ x: out.x, y: top, w: heavy, h: BAR })
                    bar({ x: out.x + out.w - heavy, y: top, w: heavy, h: BAR })
                }
            }

            this._size.set_text(`${Math.round(this._rect.w)} × ${Math.round(this._rect.h)}`, -1)
            const [tw, th] = this._size.get_pixel_size()
            const [pw, ph] = [tw + 20, th + 8]
            // above the selection, else under it, else inside its top edge
            const gap = 6 + HEAVY
            const top = y >= ph + gap ? y - gap - ph : y + rh + gap + ph <= h ? y + rh + gap : y + gap
            const left = Math.round(Math.max(0, Math.min(w - pw, x + (rw - pw) / 2)))
            const plate = captured({ x: left, y: top, w: pw, h: ph }, scale)
            round(PLATE, plate, 8)
            border(PLATE_EDGE, plate, 8, stroke(1, scale))
            s.save()
            s.translate(new Graphene.Point({ x: plate.x + 10, y: plate.y + 4 }))
            s.append_layout(this._size, INK)
            s.restore()
        }
    },
)
type Selection = InstanceType<typeof Selection>

export function ShotPreview() {
    let win: Astal.Window
    let box: Gtk.Box
    let timer: { cancel: () => void } | null = null

    // slide back out past the screen edge, then hide
    const dismiss = (m: Motion) => {
        m.animate({
            ...LEAVE.edge,
            done: () => {
                if (m.get_parent() !== box) return
                box.remove(m)
                win.visible = false
            },
        })
    }

    previewFn = (file) => {
        timer?.cancel()
        let c
        while ((c = box.get_first_child())) box.remove(c)

        // laid out like a toast's NotifRow: 48px thumbnail · app / now · summary · actions
        const card = new Gtk.Box({ spacing: 12 })
        card.add_css_class("mb-menu")
        card.add_css_class("toast")
        card.add_css_class("shot-toast")
        const motion = new Motion()
        motion.append(card)

        try {
            // a centred square crop, drawn at 48px (an image sizes to pixelSize, a picture to its texture)
            const full = GdkPixbuf.Pixbuf.new_from_file(file)
            const side = Math.min(full.width, full.height)
            const square = full
                .new_subpixbuf((full.width - side) >> 1, (full.height - side) >> 1, side, side)
                .scale_simple(120, 120, GdkPixbuf.InterpType.BILINEAR)!
            const pic = Gtk.Image.new_from_paintable(Gdk.Texture.new_for_pixbuf(square))
            pic.pixelSize = 48
            pic.valign = Gtk.Align.START
            pic.overflow = Gtk.Overflow.HIDDEN
            pic.add_css_class("shot-thumb")
            card.append(pic)
        } catch (e) {
            console.error(e)
        }

        const text = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 3, hexpand: true })
        const head = new Gtk.Box()
        const app = new Gtk.Label({ label: "Screenshot", xalign: 0, hexpand: true })
        app.add_css_class("app")
        const time = new Gtk.Label({ label: "now" })
        time.add_css_class("notif-time")
        head.append(app)
        head.append(time)
        const title = new Gtk.Label({ label: `Saved to ${DIR.replace(HOME, "~")}`, xalign: 0, wrap: true })
        title.add_css_class("summary")
        text.append(head)
        text.append(title)

        const actions = new Gtk.Box({ spacing: 6, halign: Gtk.Align.START })
        actions.add_css_class("actions")
        const action = (label: string, cmd: string[]) => {
            const b = new Gtk.Button({ label })
            b.connect("clicked", () => {
                execAsync(cmd).catch(console.error)
                dismiss(motion)
            })
            actions.append(b)
        }
        action(EDITOR ? "Edit" : "Open", EDITOR ? [...EDITOR, file] : ["xdg-open", file])
        action("Copy", ["sh", "-c", 'wl-copy --type image/png < "$1"', "sh", file])
        text.append(actions)
        card.append(text)

        const click = new Gtk.GestureClick()
        click.connect("pressed", (_, _n, x, y) => {
            // the buttons handle their own click
            const hit = card.pick(x, y, Gtk.PickFlags.DEFAULT)
            if (hit && (hit instanceof Gtk.Button || hit.get_ancestor(Gtk.Button.$gtype))) return
            execAsync(["xdg-open", file]).catch(console.error)
            dismiss(motion)
        })
        card.add_controller(click)

        motion.animate(ENTER.edge)
        box.append(motion)
        win.visible = true
        timer = timeout(4500, () => dismiss(motion))
    }

    return (
        <window
            $={(self) => (win = self)}
            visible={false}
            name="shotpreview"
            namespace="shotpreview"
            class="Toasts"
            layer={Astal.Layer.OVERLAY}
            exclusivity={Astal.Exclusivity.IGNORE}
            anchor={Astal.WindowAnchor.BOTTOM | Astal.WindowAnchor.RIGHT}
            application={app}
        >
            <box $={(self) => (box = self)} orientation={Gtk.Orientation.VERTICAL} />
        </window>
    )
}

export default function Screenshot() {
    const mon = app.get_monitors()[0]
    const geo = mon.get_geometry()
    const bounds: Rect = { x: 0, y: 0, w: geo.width, h: geo.height }
    let win: Astal.Window
    let area: Selection
    let busy = false
    // the region outlives a session (not an ags restart)
    let region: Rect | null = null
    // window mode: hyprctl's clients and shown workspaces, fetched once per session
    let clients: Client[] = []
    let shown: number[] = []
    let loaded = false
    let rounding = 0
    let hover: Client | null = null
    let locked = false
    // the drag in progress
    let dragging = false
    let hit: Hit = "new"
    let start: Rect = bounds
    let from: [number, number] = [0, 0]

    const local = (c: Client | null): Rect | null =>
        c && { x: c.at[0] - geo.x, y: c.at[1] - geo.y, w: c.size[0], h: c.size[1] }
    const under = (x: number, y: number) => windowAt(clients, shown, x + geo.x, y + geo.y)

    const draw = () => {
        const m = mode.get()
        if (m === "region") area.paint(m, region, !(dragging && hit === "new"))
        // fullscreen windows and the desk (hypr/conf/desk.lua, workspace 10) have square corners
        else if (m === "window") area.paint(m, local(hover), false, hover?.fullscreen === 2 || hover?.workspace.id === 10 ? 0 : rounding)
        else area.paint(m, null)
    }

    const loadWindows = async () => {
        try {
            const [c, m, o] = await Promise.all([
                execAsync(["hyprctl", "clients", "-j"]),
                execAsync(["hyprctl", "monitors", "-j"]),
                execAsync(["hyprctl", "getoption", "decoration:rounding", "-j"]),
            ])
            rounding = JSON.parse(o).int ?? 0
            clients = JSON.parse(c)
            shown = JSON.parse(m)
                .flatMap((o: any) => [o.activeWorkspace?.id, o.specialWorkspace?.id])
                .filter(Boolean)
            // start on the focused window until the pointer moves
            if (!hover) hover = clients.find((c) => c.focusHistoryID === 0) ?? null
            draw()
        } catch (e) {
            console.error("screenshot windows:", e)
        }
    }

    // redraw for the toolbar's current mode
    const refresh = () => {
        const m = mode.get()
        if (m === "window" && !loaded) {
            loaded = true
            loadWindows()
        }
        area.set_cursor_from_name(m === "region" ? "crosshair" : "default")
        draw()
    }

    const capture = async (geometry?: string) => {
        if (busy) return
        busy = true
        try {
            closeFn()
            await new Promise<void>((r) => timeout(180, () => r()))
            await execAsync(["mkdir", "-p", DIR])
            const file = `${DIR}/shot_${stamp()}.png`
            await grab(file, geometry)
            previewFn(file)
            execAsync([
                "sh", "-c",
                'wl-copy --type image/png < "$1" >/dev/null 2>&1 &',
                "sh", file,
            ]).catch(console.error)
        } catch (e) {
            console.error("screenshot error:", e)
        } finally {
            busy = false
        }
    }

    shootFn = (geometry) => { capture(geometry) }
    openFn = () => {
        if (busy) return
        if (recording.get()) { stopRecording(); return }
        region ??= defaultRect(bounds)
        hover = null
        locked = false
        loaded = false
        win.visible = true
        app.get_window("shotmenu")?.set_visible(true)
        refresh()
    }
    closeFn = () => {
        win.visible = false
        app.get_window("shotmenu")?.set_visible(false)
    }
    targetFn = () => {
        const m = mode.get()
        if (m === "screen") return undefined
        const r = m === "region" ? region : local(hover)
        return r && r.w >= 1 && r.h >= 1 ? geometry(r, geo) : null
    }
    mode.subscribe(() => win.visible && refresh())

    return (
        <window
            $={(self) => {
                win = self
                const key = new Gtk.EventControllerKey()
                key.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
                key.connect("key-pressed", (_, keyval) => {
                    switch (keyval) {
                        case Gdk.KEY_Escape:
                            closeFn()
                            return true
                        case Gdk.KEY_Return:
                        case Gdk.KEY_KP_Enter:
                        case Gdk.KEY_space:
                            captureShot()
                            return true
                    }
                    return false
                })
                self.add_controller(key)
            }}
            visible={false}
            name="shot"
            namespace="shot"
            class="Shot"
            gdkmonitor={mon}
            layer={Astal.Layer.OVERLAY}
            // ON_DEMAND, not EXCLUSIVE: Hyprland forces the pointer onto an exclusive layer, so the
            // toolbar (`shotmenu`) could never be clicked. ON_DEMAND still takes focus when mapped.
            keymode={Astal.Keymode.ON_DEMAND}
            exclusivity={Astal.Exclusivity.IGNORE}
            anchor={
                Astal.WindowAnchor.TOP | Astal.WindowAnchor.BOTTOM |
                Astal.WindowAnchor.LEFT | Astal.WindowAnchor.RIGHT
            }
            application={app}
        >
            <Selection
                $={(self: Selection) => {
                    area = self

                    // the cursor previews what a drag would do; in window mode, the pointer picks
                    const motion = new Gtk.EventControllerMotion()
                    motion.connect("motion", (_, x, y) => {
                        if (dragging) return
                        const m = mode.get()
                        if (m === "region" && region) {
                            self.set_cursor_from_name(CURSOR[hitTest(region, x, y)])
                        } else if (m === "window" && !locked) {
                            const c = under(x, y)
                            if (c !== hover) {
                                hover = c
                                draw()
                            }
                        }
                    })
                    self.add_controller(motion)

                    const drag = new Gtk.GestureDrag()
                    drag.connect("drag-begin", (_, x, y) => {
                        if (mode.get() !== "region" || !region) return
                        dragging = true
                        start = region
                        hit = hitTest(region, x, y)
                        from = [x, y]
                        self.set_cursor_from_name(CURSOR[hit])
                        draw()
                    })
                    drag.connect("drag-update", (_, dx, dy) => {
                        if (!dragging) return
                        region = dragRect(start, hit, from, dx, dy, bounds)
                        draw()
                    })
                    drag.connect("drag-end", (g, dx, dy) => {
                        if (mode.get() === "window") {
                            // a click (not a drag) locks the window under it
                            const [, x, y] = g.get_start_point()
                            if (Math.abs(dx) < 6 && Math.abs(dy) < 6) {
                                hover = under(x, y)
                                locked = !!hover
                                draw()
                            }
                            return
                        }
                        if (!dragging) return
                        dragging = false
                        region = dragRect(start, hit, from, dx, dy, bounds)
                        // a slip (or a collapse to nothing) puts the previous rect back
                        if (region.w < 6 || region.h < 6) region = start
                        self.set_cursor_from_name(CURSOR[hit])
                        draw()
                    })
                    self.add_controller(drag)
                }}
            />
        </window>
    )
}
