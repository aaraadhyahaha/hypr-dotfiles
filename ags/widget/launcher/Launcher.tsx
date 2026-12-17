import app from "ags/gtk4/app"
import { Astal, Gtk, Gdk } from "ags/gtk4"
import { Motion, ENTER, LEAVE, MOTION } from "../common/motion"
import GlassSurface from "../common/GlassSurface"
import { surfaceTop } from "../common/surface"
import { attachAppDrag, attachFileDrag } from "../common/fileDrag"
import { appDrop, dropTaken } from "../dock/dropModel.ts"
import Pango from "gi://Pango"
import Apps from "gi://AstalApps"
import { toggleWallpapers } from "../wallpapers/Wallpapers"
import { toggleFiles, openPath, showInFolder, searchIndex, indexFiles, isIndexing } from "../files/Files"
import { timeout } from "ags/time"
import { execAsync } from "ags/process"
import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { readFile, writeFile } from "ags/file"
import { takeMode, looksLikeMath, cleanCalc, qalcExpr, webUrl, parseEmojiData, searchEmoji, bump, rank, placeExtras, footerActions, type Emoji, type Frecency, type Item, type Mode } from "./model"
import { parseAction, riskyPrefix } from "./actionsModel"
import { actionItems, refreshActions } from "./actions"
import { type Recent, isPdf, matchRecent, mergePaths, tildePath } from "./filesModel"
import { listRecent, addRecent, fileIcon, loadPreview, emptyPreview, PREVIEW_W } from "./preview"
import emojiTsv from "./emojiData"

const FRECENCY_FILE = `${GLib.get_home_dir()}/.cache/ags-launcher.json`
// fuzzy order wins past this many apps; frecency only reorders the top few
const APP_WINDOW = 8

// loaded once at startup, then kept in memory
let frecency: Frecency = (() => {
    try { return JSON.parse(readFile(FRECENCY_FILE)) } catch { return {} }
})()

const saveFrecency = () => {
    try { writeFile(FRECENCY_FILE, JSON.stringify(frecency)) } catch (e) { console.error(e) }
}

const copy = (text: string) => execAsync(["wl-copy", text]).catch(console.error)
const openUrl = (url: string) => execAsync(["xdg-open", url]).catch(console.error)

// quick actions wear the icon of the app that carries them out
const BROWSER_ICON =
    Gio.AppInfo.get_default_for_uri_scheme("https")?.get_icon()?.to_string() ?? "web-browser"

const webItem = (q: string): Item => ({
    name: `Search Google for "${q}"`,
    iconName: BROWSER_ICON,
    hint: "Search",
    launch: () => openUrl(webUrl(q)),
})

const calcItem = (q: string, result: string): Item => ({
    name: result,
    description: q,
    iconName: "accessories-calculator",
    hint: "Copy",
    launch: () => copy(result),
    altHint: "Copy with sum",
    alt: () => copy(`${q} = ${result}`),
})

const EMOJI = parseEmojiData(emojiTsv)

const emojiItem = (e: Emoji): Item => ({
    key: `emoji:${e.glyph}`,
    name: e.name,
    glyph: e.glyph,
    hint: "Copy",
    launch: () => copy(e.glyph),
})

// setsid -f detaches the command so it outlives the launcher and execAsync returns at once
const runDetached = (cmd: string) =>
    execAsync(["setsid", "-f", "sh", "-c", cmd]).catch(console.error)
const runInTerminal = (cmd: string) =>
    execAsync(["setsid", "-f", "kitty", "--hold", "sh", "-c", cmd]).catch(console.error)

const shellItems = (cmd: string): Item[] => [
    {
        name: `Run ${cmd}`,
        description: "In the background",
        iconName: "kitty",
        hint: "Run",
        launch: () => runDetached(cmd),
        altHint: "Run in terminal",
        alt: () => runInTerminal(cmd),
    },
    {
        name: "Run in terminal",
        description: cmd,
        iconName: "kitty",
        hint: "Run",
        launch: () => runInTerminal(cmd),
    },
]

const WALLPAPER_ITEM: Item = {
    name: "Wallpapers",
    description: "Pick a wallpaper",
    iconName: "preferences-desktop-theme",
    launch: () => toggleWallpapers(),
}

const FILES_ITEM: Item = {
    name: "Search Files",
    description: "Fuzzy find files and folders",
    iconName: "org.gnome.Nautilus",
    launch: () => toggleFiles(),
}

const fileItem = (path: string): Item => ({
    name: GLib.path_get_basename(path),
    description: tildePath(GLib.path_get_dirname(path), GLib.get_home_dir()),
    preview: path,
    hint: "Open",
    launch: () => { addRecent(path); openPath(path) },
    altHint: "Show in folder",
    alt: () => showInFolder(path),
})

const NO_RECENT_PDF: Item = { name: "No recent PDFs yet", description: "Type to search your home folder", symbol: "history" }
const NO_RECENT: Item = { name: "No recent files yet", description: "Type to search your home folder", symbol: "history" }
const SEARCHING: Item = { name: "Searching…", symbol: "search" }
const INDEXING: Item = { name: "Indexing your files…", description: "Matches show up as soon as it's done", symbol: "hourglass_empty" }
const noMatch = (q: string, what = "files"): Item => ({ name: `No ${what} match “${q}”`, description: "Try fewer or different letters", symbol: "search_off" })

const MAX = 40
// glass: the preview pane's old card fill becomes static nested glass ($radius-sm)
const LAUNCHER_PLATTERS = { "lnch-preview": { tint: "ink" as const, radius: 8 } }
// the list's max height; the preview pane is exactly this tall, so the card never jumps
const LIST_H = 380
// the recent list is read once per open, newest first
const RECENT_MAX = 200
// PDF mode with nothing typed: a short list, so there is little to scan
const RECENT_PDFS = 5
// a row's identity across re-renders (two files can share a name)
const idOf = (a?: Item) => a?.preview ?? a?.name
// call `changed` (debounced) when a .desktop file is added, removed or edited in any XDG
// applications dir; the monitors live as long as the shell, so they're kept here from GC
const appMonitors: Gio.FileMonitor[] = []
function watchApps(changed: () => void) {
    let pending: ReturnType<typeof timeout> | null = null
    const dirs = [GLib.get_user_data_dir(), ...GLib.get_system_data_dirs()].map((d) => `${d}/applications`)
    for (const dir of new Set(dirs)) {
        if (!GLib.file_test(dir, GLib.FileTest.IS_DIR)) continue
        const mon = Gio.File.new_for_path(dir).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null)
        mon.connect("changed", () => {
            // an install touches many files at once: rescan once it settles
            pending?.cancel()
            pending = timeout(500, () => { pending = null; changed() })
        })
        appMonitors.push(mon)
    }
}

let toggleFn = (_prefill?: string) => { }
export const toggleLauncher = (prefill?: string) => toggleFn(prefill)

export default function Launcher() {
    const apps = new Apps.Apps()
    // rescan .desktop files only when one changes, not on every open (~5ms before the first frame)
    watchApps(() => {
        apps.reload()
        if (win?.visible && mode === "apps") search(idOf(results[sel]) ?? "")
    })
    let win: Astal.Window
    let list: Gtk.Box
    let entry: Gtk.Entry
    let results: Item[] = []
    let scroller: Gtk.ScrolledWindow
    let armed = false
    let lastX: number | null = null
    let lastY: number | null = null
    let rows: Gtk.Box[] = []
    let sel = 0
    // the mode tab left of the field; the field holds only the query
    let mode: Mode = "apps"
    let modeTab: Gtk.Revealer
    let modeChip: Gtk.Label
    let modeMotion: Motion
    // set while the code rewrites the field, so its notify doesn't search twice
    let quiet = false
    let debounce: { cancel: () => void } | null = null
    let seq = 0
    let body: Gtk.Box
    let foot: Gtk.Box
    let pane: Gtk.Box
    let paneMotion: Motion
    // what the pane shows (a path, or "" for the placeholder) and the load in flight
    let paneFor: string | null = null
    let paneCancel: Gio.Cancellable | null = null
    let recent: Recent[] | null = null
    let indexed = false
    // a file row is being dragged; the card is hidden, but keeps its state for a cancelled drag
    let dragging = false
    // a render that arrived mid-drag (a late index search): run on drag end, so the dragged row stays put
    let renderLater: { keep?: string } | null = null

    const swapPane = (w: Gtk.Widget) => {
        let c
        while ((c = paneMotion.get_first_child())) paneMotion.remove(c)
        paneMotion.append(w)
        paneMotion.animate(ENTER.swap)
    }

    // the old content stays until the new one is ready, so arrowing never shows a blank pane
    const showPreview = (a?: Item) => {
        if (!pane.visible) return
        const path = a?.preview ?? ""
        if (path === paneFor) return
        paneFor = path
        paneCancel?.cancel()
        paneCancel = null
        if (!path) return swapPane(emptyPreview("draft", "Select a file to preview it"))
        const cancel = (paneCancel = new Gio.Cancellable())
        loadPreview(path, win.get_scale_factor(), cancel)
            .then((w) => { if (!cancel.is_cancelled()) swapPane(w) })
            .catch((e) => {
                if (cancel.is_cancelled()) return
                console.error("launcher preview:", path, e)
                swapPane(emptyPreview("error", "Can't preview this file"))
            })
    }

    const setPane = (on: boolean) => {
        if (pane.visible === on) return
        pane.visible = on
        // .wide: the card makes room for the pane
        const card = body.get_parent()!
        if (on) card.add_css_class("wide")
        else {
            card.remove_css_class("wide")
            paneCancel?.cancel()
            paneCancel = null
            paneFor = null
        }
    }

    // work after the open motion (see `open`); cancelled if the launcher closes first.
    // Read the quick actions' state once now, so the first open has it too
    let settle: ReturnType<typeof timeout> | null = null
    refreshActions()

    // hiding is instant; Hyprland fades the last frame out
    const close = () => {
        settle?.cancel()
        settle = null
        win.visible = false
    }

    // footer: the selected row's actions, primary (↵) at the right end; keeps its height when
    // empty so the card never changes size for it (P3)
    const showFooter = (item?: Item) => {
        let c
        while ((c = foot.get_first_child())) foot.remove(c)
        for (const { label, keys } of footerActions(item).reverse()) {
            const action = new Gtk.Box({ spacing: 6 })
            action.add_css_class("lnch-foot-action")
            action.append(new Gtk.Label({ label }))
            for (const k of keys) {
                const cap = new Gtk.Label({ label: k })
                cap.add_css_class("lnch-key")
                action.append(cap)
            }
            foot.append(action)
        }
    }

    const setSel = (i: number) => {
        if (!rows.length) { showFooter(); return }
        sel = (i + rows.length) % rows.length
        rows.forEach((r, idx) =>
            // "selected": the glass's droplet, sliding to the new row
            // a message row (no action) is never drawn as selected: it can't be acted on (P5)
            idx === sel && results[idx]?.launch ? (r.add_css_class("sel"), r.add_css_class("selected")) : (r.remove_css_class("sel"), r.remove_css_class("selected")))
        showPreview(results[sel])
        showFooter(results[sel])
        const a = rows[sel].get_allocation()
        const adj = scroller.get_vadjustment()
        if (a.y < adj.value) adj.value = a.y
        else if (a.y + a.height > adj.value + adj.page_size)
            adj.value = a.y + a.height - adj.page_size
    }

    const launch = (a?: Item, key: "launch" | "alt" | "extra" = "launch") => {
        if (!a) return
        const fn = a[key]
        if (!fn) return
        if (a.key) {
            frecency = bump(frecency, a.key, Date.now())
            saveFrecency()
        }
        if (!a.stay) close()
        fn()
    }

    // `keep`: the name of the row to stay on, for a data refresh under an unchanged query
    const render = (keep?: string) => {
        if (dragging) { renderLater = { keep }; return }
        armed = false
        if (keep === undefined) scroller.get_vadjustment().set_value(0)
        let c
        while ((c = list.get_first_child())) list.remove(c)
        rows = []
        results.forEach((a, i) => {
            const row = new Gtk.Box({ spacing: 12 })
            row.add_css_class("lnch-row")
            row.add_css_class("glass-item")
            // 32px tile: a framed glyph/symbol, or the app's own icon at full size
            const tile = new Gtk.Box({ valign: Gtk.Align.CENTER, homogeneous: true })
            tile.add_css_class("lnch-tile")
            if (a.glyph) {
                const g = new Gtk.Label({ label: a.glyph })
                g.add_css_class("glyph")
                tile.append(g)
            } else if (a.symbol) {
                const s = new Gtk.Label({ label: a.symbol })
                s.add_css_class("icon")
                s.add_css_class("fill")
                s.add_css_class("symbol")
                tile.append(s)
            } else {
                // app/file icons carry their own shape: fill the whole tile, no frame
                tile.add_css_class("bare")
                tile.append(a.preview
                    ? new Gtk.Image({ gicon: fileIcon(a.preview), pixelSize: 32 })
                    : new Gtk.Image({ iconName: a.iconName ?? "application-x-executable", pixelSize: 32 }))
            }
            const text = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, valign: Gtk.Align.CENTER, hexpand: true })
            // file rows take the width they're given, so a long name can't widen the card;
            // the middle of a folder path is the part worth losing
            const fit = a.preview ? { widthChars: 1, maxWidthChars: 1 } : { maxWidthChars: 48 }
            const name = new Gtk.Label({ label: a.name, xalign: 0, ...fit, ellipsize: Pango.EllipsizeMode.END })
            name.add_css_class("name")
            text.append(name)
            if (a.description) {
                const d = new Gtk.Label({
                    label: a.description, xalign: 0, ...fit,
                    ellipsize: a.preview ? Pango.EllipsizeMode.MIDDLE : Pango.EllipsizeMode.END,
                })
                d.add_css_class("desc")
                text.append(d)
            }
            row.append(tile)
            row.append(text)
            if (a.level !== undefined) {
                const meter = new Gtk.ProgressBar({ fraction: a.level, valign: Gtk.Align.CENTER })
                meter.add_css_class("lnch-level")
                row.append(meter)
            }
            // the selected row's keys are named in the footer (showFooter), not on the row
            if (!a.launch) {
                // a message, not a result: a centred stack (symbol over text), like the preview's placeholder
                row.add_css_class("info")
                row.orientation = Gtk.Orientation.VERTICAL
                row.spacing = 4
                tile.halign = Gtk.Align.CENTER
                text.halign = Gtk.Align.CENTER
                name.xalign = 0.5
                text.get_last_child()?.set_property("xalign", 0.5)
            }
            const click = new Gtk.GestureClick()
            // released, not pressed: a drag claims the press and resets this gesture
            click.connect("released", () => launch(a))
            row.add_controller(click)
            const hover = new Gtk.EventControllerMotion()
            hover.connect("enter", () => { if (armed && !dragging) setSel(i) })
            row.add_controller(hover)
            const path = a.preview
            if (path) attachFileDrag(row, path, {
                begin: () => {
                    dragging = true
                    close()
                },
                end: (dropped) => {
                    dragging = false
                    const later = renderLater
                    renderLater = null
                    if (dropped) {
                        // a dropped file counts as used, like opening it
                        addRecent(path)
                        if (later) render(later.keep)
                        return
                    }
                    // cancelled: bring the card back as it was (query, mode tab, selection, preview),
                    // without open()'s reset; hover stays off until the pointer really moves
                    if (later) render(path)
                    armed = false; lastX = null; lastY = null
                    win.visible = true
                    entry.grab_focus()
                },
            })
            // an app row can be dragged onto the dock to pin it (app rows carry key app:<id>.desktop)
            const appId = !path && a.key?.startsWith("app:") && a.key.endsWith(".desktop") ? a.key.slice(4, -8) : null
            let taken = 0 // the dock's app-drop count when this row's drag began
            if (appId) attachAppDrag(row, appId, a.iconName, {
                begin: () => {
                    taken = appDrop.n
                    dragging = true
                    close()
                },
                end: () => {
                    dragging = false
                    const later = renderLater
                    renderLater = null
                    // the dock says whether it took the app (the drag's own cancel flag is unreliable here)
                    if (dropTaken(taken)) {
                        if (later) render(later.keep)
                        return
                    }
                    // not taken: the card comes back as it was
                    if (later) render(a.name)
                    armed = false; lastX = null; lastY = null
                    win.visible = true
                    entry.grab_focus()
                },
            })
            list.append(row)
            rows.push(row)
        })
        const kept = keep === undefined ? -1 : results.findIndex((r) => idOf(r) === keep)
        setSel(Math.max(0, kept))
        // a layer-shell surface keeps its largest size; re-measure so the card hugs the list
        win.set_default_size(-1, -1)
        win.queue_resize()
    }

    const MODE_LABEL: Record<Mode, string> = { apps: "", calc: "Calc", emoji: "Emoji", shell: "Run", web: "Web", files: "Files", pdfs: "PDF" }
    const PLACEHOLDER: Record<Mode, string> = {
        apps: "Search apps…",
        calc: "Expression or conversion…",
        emoji: "Search emoji…",
        shell: "Command…",
        web: "Search the web…",
        files: "Search files…",
        pdfs: "Search PDFs…",
    }

    // the tab widens in from the field's left edge; `animate` off snaps it (a fresh open)
    const setMode = (m: Mode, animate = true) => {
        entry.placeholderText = PLACEHOLDER[m]
        if (m === mode) return
        mode = m
        modeTab.transitionDuration = animate ? MOTION.base : 0
        if (m === "apps") {
            if (animate) modeMotion.animate(LEAVE.content)
            modeTab.revealChild = false
            return
        }
        modeChip.label = MODE_LABEL[m]
        modeTab.revealChild = true
        if (animate) modeMotion.animate(ENTER.side)
        else { modeMotion.stop(); modeMotion.set({}) }
    }

    // puts `text` in the field; a leading prefix becomes the mode tab
    const setQuery = (text: string, animate = true) => {
        const took = takeMode(text)
        setMode(took?.mode ?? "apps", animate)
        quiet = true
        entry.set_text(took?.rest ?? text)
        quiet = false
        entry.set_position(-1)
        search()
    }

    const onText = () => {
        if (quiet) return
        if (mode === "apps" && takeMode(entry.text)) return setQuery(entry.text)
        search()
    }

    // qalc runs after a short pause; `seq` drops answers for stale input
    const calc = (q: string, done: (it: Item | null) => void) => {
        debounce?.cancel()
        const my = ++seq
        debounce = timeout(100, () => {
            execAsync(["qalc", "-t", qalcExpr(q)])
                .then((out) => {
                    if (my !== seq) return
                    const r = cleanCalc(q, out)
                    done(r ? calcItem(q, r) : null)
                })
                .catch(() => { if (my === seq) done(null) })
        })
    }

    const search = (keep?: string) => {
        const q = entry.text.trim()
        debounce?.cancel()
        seq++
        setPane(mode === "files" || mode === "pdfs")

        if (mode === "calc") {
            // the last answer stays until the new one lands: clearing first flashed an empty card
            // and re-ramped the selection on every keystroke (P3)
            if (!q) { results = []; render(); return }
            calc(q, (it) => { results = it ? [it] : []; render() })
            return
        }
        if (mode === "emoji") {
            // with no query, show the most used first; otherwise keep match tiers
            const hits = searchEmoji(EMOJI, q, MAX).map(emojiItem)
            results = rank(hits, frecency, Date.now(), (i) => i.key!, q ? 0 : hits.length)
            render()
            return
        }
        if (mode === "shell") {
            results = q ? shellItems(q) : []
            render()
            return
        }
        if (mode === "web") {
            results = q ? [webItem(q)] : []
            render()
            return
        }
        if (mode === "files" || mode === "pdfs") {
            filesSearch(q, keep)
            return
        }

        const t = q
        const lq = t.toLowerCase()
        const matches: Item[] = (t ? apps.fuzzy_query(t) : apps.list).slice(0, MAX).map((a): Item => ({
            key: `app:${a.entry}`,
            name: a.name,
            description: a.description,
            iconName: a.iconName,
            launch: () => a.launch(),
        }))
        const found = rank(matches, frecency, Date.now(), (i) => i.key!, t ? APP_WINDOW : matches.length)
        const extras: Item[] = []
        if (lq.length >= 2 && "wallpapers".startsWith(lq)) extras.push(WALLPAPER_ITEM)
        if (lq.length >= 2 && "recent files".startsWith(lq)) extras.push(recentItem)
        if (lq.length >= 2 && ("search files".startsWith(lq) || "find files".startsWith(lq))) extras.push(FILES_ITEM)
        // a typed quick action ranks first, except a session-ender reached by prefix ("reb"),
        // which waits below the apps so a quick Enter can't fire it
        const intent = parseAction(t)
        const acts = intent ? actionItems(intent) : []
        const risky = intent ? riskyPrefix(t, intent) : false
        const base = [...(risky ? [] : acts), ...placeExtras(found, extras, t)].slice(0, MAX)
        const tail = [...(risky ? acts : []), ...(t ? [webItem(t)] : [])]
        results = [...base, ...tail]
        render()
        if (looksLikeMath(t)) {
            calc(t, (it) => {
                if (!it) return
                results = [it, ...base, ...tail]
                render()
            })
        }
    }

    // opens files mode in place
    const recentItem: Item = {
        name: "Recent Files",
        description: "Browse and preview them · type / to search",
        iconName: "document-open-recent",
        hint: "Browse",
        stay: true,
        launch: () => setQuery("/"),
    }

    // recent matches show at once; the fd index's answer follows and merges in below them
    const filesSearch = (q: string, keep?: string) => {
        const pdfs = mode === "pdfs"
        if (!indexed) {
            // the index refreshes once per open; whatever's on screen re-runs when it lands
            indexed = true
            indexFiles().then(() => {
                if (win.visible && (mode === "files" || mode === "pdfs")) search(idOf(results[sel]))
            })
        }
        recent ??= listRecent(RECENT_MAX)
        const pool = pdfs ? recent.filter((r) => isPdf(r.path)) : recent
        // the recent list can hold one file under two spellings of its address: merging drops the repeat
        const hits = mergePaths(matchRecent(pool, q, RECENT_MAX).map((r) => r.path), [], pdfs && !q ? RECENT_PDFS : MAX)
        if (!q) {
            results = hits.length ? hits.map(fileItem) : [pdfs ? NO_RECENT_PDF : NO_RECENT]
            render(keep)
            return
        }
        // nothing recent matches: keep the last file rows up until the index answers, so typing doesn't flash
        if (hits.length || !results.some((r) => r.preview)) {
            results = hits.length ? hits.map(fileItem) : [SEARCHING]
            render(keep)
        }
        const my = seq
        debounce = timeout(100, () => {
            searchIndex(q, MAX, pdfs ? "\\.pdf$" : "").then((paths) => {
                if (my !== seq) return
                const cur = idOf(results[sel])
                const all = mergePaths(hits, paths, MAX)
                results = all.length ? all.map(fileItem) : [isIndexing() ? INDEXING : noMatch(q, pdfs ? "PDFs" : "files")]
                render(cur)
            })
        })
    }

    const open = (prefill = "") => {
        armed = false; lastX = null; lastY = null
        recent = null
        indexed = false
        setQuery(prefill, false)
        win.visible = true
        entry.grab_focus()
        // refreshing the quick actions' state spawns processes (~10ms), which the first frame
        // doesn't need: it waits out the open motion, and until then rows use the last state
        settle?.cancel()
        settle = timeout(MOTION.enter, () => {
            settle = null
            refreshActions()
        })
    }

    toggleFn = (prefill) => (win.visible ? close() : open(prefill))

    return (
        <window
            $={(self) => {
                win = self
                const key = new Gtk.EventControllerKey()
                key.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
                key.connect("key-pressed", (_, keyval, _code, state) => {
                    if (keyval === Gdk.KEY_Escape) { close(); return true }
                    if (keyval === Gdk.KEY_Down) { setSel(sel + 1); return true }
                    if (keyval === Gdk.KEY_Up) { setSel(sel - 1); return true }
                    // Backspace on an empty field drops the mode tab
                    if (keyval === Gdk.KEY_BackSpace && mode !== "apps" && !entry.text) { setQuery(""); return true }
                    if ((keyval === Gdk.KEY_Return || keyval === Gdk.KEY_KP_Enter) && state & Gdk.ModifierType.SHIFT_MASK) {
                        launch(results[sel], "alt")
                        return true
                    }
                    if ((keyval === Gdk.KEY_Return || keyval === Gdk.KEY_KP_Enter) && state & Gdk.ModifierType.ALT_MASK) {
                        launch(results[sel], "extra")
                        return true
                    }
                    // Ctrl+C on a file row copies its path, unless there's text selected to copy
                    const path = results[sel]?.preview
                    if (keyval === Gdk.KEY_c && state & Gdk.ModifierType.CONTROL_MASK && path && !entry.get_selection_bounds()[0]) {
                        close()
                        copy(path)
                        return true
                    }
                    return false
                })
                self.add_controller(key)

                const mv = new Gtk.EventControllerMotion()
                mv.connect("motion", (_, x, y) => {
                    if (lastX !== null && (x !== lastX || y !== lastY)) armed = true
                    lastX = x
                    lastY = y
                })
                self.add_controller(mv)
            }}
            visible={false}
            name="launcher"
            namespace="launcher"
            class="Launcher"
            layer={Astal.Layer.OVERLAY}
            keymode={Astal.Keymode.EXCLUSIVE}
            exclusivity={Astal.Exclusivity.IGNORE}
            // pinned from the top, so the search field holds still while results change height
            anchor={Astal.WindowAnchor.TOP}
            marginTop={surfaceTop()}
            application={app}
        >
            {/* regular glass: the selected result is the one droplet; the preview pane is a
                platter; the search field stays a field */}
            <GlassSurface mode="regular" itemRadius={8} platters={LAUNCHER_PLATTERS} snapIn>
            <box class="lnch" orientation={Gtk.Orientation.VERTICAL}>
                <box class="lnch-search" spacing={12}>
                    <label class="icon lnch-search-icon" label="search" />
                    <box hexpand>
                        <revealer
                            $={(self) => (modeTab = self)}
                            transitionType={Gtk.RevealerTransitionType.SLIDE_RIGHT}
                            valign={Gtk.Align.CENTER}
                        >
                            <Motion $={(self) => (modeMotion = self)}>
                                <label $={(self) => (modeChip = self)} class="lnch-mode" />
                            </Motion>
                        </revealer>
                        <entry
                            $={(self) => (entry = self)}
                            hexpand
                            placeholderText="Search apps…"
                            onNotifyText={onText}
                            onActivate={() => launch(results[sel])}
                        />
                    </box>
                </box>
                <box $={(self) => (body = self)} class="lnch-body" spacing={8}>
                    <scrolledwindow
                        $={(self) => (scroller = self)}
                        hexpand
                        propagateNaturalHeight
                        maxContentHeight={LIST_H}
                        hscrollbarPolicy={Gtk.PolicyType.NEVER}
                    >
                        <box $={(self) => (list = self)} class="lnch-list" orientation={Gtk.Orientation.VERTICAL} />
                    </scrolledwindow>
                    <box
                        $={(self) => (pane = self)}
                        class="lnch-preview"
                        visible={false}
                        valign={Gtk.Align.START}
                        heightRequest={LIST_H}
                    >
                        <Motion $={(self) => (paneMotion = self)} widthRequest={PREVIEW_W} hexpand={false} />
                    </box>
                </box>
                <box $={(self) => (foot = self)} class="lnch-foot" halign={Gtk.Align.END} spacing={16} />
            </box>
            </GlassSurface>
        </window>
    )
}