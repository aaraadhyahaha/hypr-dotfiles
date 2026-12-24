import GLib from "gi://GLib"
import Gio from "gi://Gio"
import Pango from "gi://Pango"
import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { execAsync } from "ags/process"
import AstalHyprland from "gi://AstalHyprland"
import { appIcon, appName } from "../common/appIcon"
import { ancestors, ppidOfStat } from "../dock/audioModel.ts"
import { type Ask, startAgent } from "./agent"
import { askerOf, plain, wording } from "./authModel.ts"

// The admin password prompt (auth.prompt): a card that hangs under the bar over a dimmed desktop, from the approved
// prototype (~/Projects/prompt-prototype). Hyprland slides the card in and out and fades the veil (hypr/conf/shell.lua).
// Both are made for each question and gone after it, so nothing of one question can show in the next.

const KDE = "/usr/lib/polkit-kde-authentication-agent-1"
const CHECK_NOTE = 400 // ms before "Checking…" shows, as on the lock screen
const SHADOW = 30 // room for the card's shadow, its margin in _auth.scss
const TOP = 40 // the card's top edge
const WIDTH = 380
const LONG = 400 // characters: some ten lines

const read = (path: string) => {
  try {
    return new TextDecoder().decode(GLib.file_get_contents(path)[1])
  } catch {
    return "" // the process is gone, or not ours to read
  }
}

function askerFor(details: Record<string, string>) {
  const self = Number(new Gio.Credentials().get_unix_pid())
  const pid = Number(details["polkit.caller-pid"] || details["polkit.subject-pid"]) || null
  const chain = ancestors(pid, (p) => ppidOfStat(read(`/proc/${p}/stat`)))
  const windows = AstalHyprland.get_default().get_clients().map((c) => ({ pid: c.get_pid(), cls: c.get_class() }))
  const command = pid ? plain(read(`/proc/${pid}/cmdline`).replaceAll("\0", " ")) : ""
  return { cls: askerOf(chain, windows, self)?.cls ?? null, command }
}

const NO_HYPHENS = Pango.AttrList.new() // a hyphen Pango adds would look like part of a command or a name
NO_HYPHENS.insert(Pango.attr_insert_hyphens_new(false))

const text = (label: string, css: string, mono = false) =>
  new Gtk.Label({
    label, attributes: NO_HYPHENS, cssClasses: mono ? [css, "mono"] : [css], xalign: 0, wrap: true, wrapMode: Pango.WrapMode.WORD_CHAR, widthChars: 1, maxWidthChars: 1, hexpand: true,
  })

function showPrompt(ask: Ask): () => void {
  const from = askerFor(ask.details)
  const words = wording(ask.message, from.command)
  const name = from.cls && (appName(from.cls) ?? from.cls)
  const { TOP: UP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor

  const who = new Gtk.Box({ cssClasses: ["who"], spacing: 8 })
  const icon = from.cls && appIcon(from.cls)
  if (icon) who.append(new Gtk.Image({ gicon: icon, pixelSize: 20 }))
  who.append(new Gtk.Label({ label: name ? `Asked by ${name}` : "Asked by a program in the background", xalign: 0 }))

  const title = text(words.title.replaceAll("/", "/\u2060"), "title") // a path doesn't break after its slashes
  const entry = new Gtk.PasswordEntry({ placeholderText: ask.user ? `Password for ${ask.user}` : "Password" })
  // Gtk's own grab_focus selects what is there, and the next key would replace it
  const focusField = () => (entry.get_delegate() as Gtk.Text).grab_focus_without_selecting()
  const note = text("", "note")
  const button = (label: string, css: string) => new Gtk.Button({ label, cssClasses: [css], valign: Gtk.Align.CENTER })
  const more = button("Details", "more"), cancel = button("Cancel", "cancel"), allow = button("Allow", "allow")
  const acts = new Gtk.Box({ cssClasses: ["acts"], spacing: 8 })
  for (const w of [more, new Gtk.Box({ hexpand: true }), cancel, allow]) acts.append(w)

  const details = new Gtk.Grid({ cssClasses: ["details"], columnSpacing: 14, rowSpacing: 4, visible: false })
  const rows: [string, string, boolean][] = [
    ["Command", words.code ? "" : from.command, true], // one that is run as someone else is above already
    ["Action", ask.action, true],
    ["Message", plain(ask.message), false],
  ]
  rows.filter(([, v]) => v).forEach(([k, v, mono], i) => {
    details.attach(new Gtk.Label({ label: k, cssClasses: ["key"], xalign: 0, yalign: 0 }), 0, i, 1, 1)
    details.attach(text(v, "value", mono), 1, i, 1, 1)
  })

  const card = new Gtk.Box({ cssClasses: ["auth-card"], orientation: Gtk.Orientation.VERTICAL, valign: Gtk.Align.START, widthRequest: WIDTH })
  card.append(title)
  card.append(who)
  if (words.message) {
    const message = text(words.message, "message", words.code)
    // shown whole, however long: it scrolls rather than pushing the field off the screen
    card.append(words.message.length < LONG ? message : new Gtk.ScrolledWindow({
      child: message, hscrollbarPolicy: Gtk.PolicyType.NEVER, minContentHeight: 160, cssClasses: ["message-box"],
    }))
  }
  for (const w of [entry, note, acts, details]) card.append(w)

  const monitors = app.get_monitors()
  const focused = AstalHyprland.get_default().get_focused_monitor()?.get_name()
  const veils = monitors.map((gdkmonitor) =>
    new Astal.Window({
      application: app, gdkmonitor, namespace: "auth-veil", cssClasses: ["AuthVeil"], layer: Astal.Layer.OVERLAY,
      exclusivity: Astal.Exclusivity.IGNORE, anchor: UP | BOTTOM | LEFT | RIGHT, child: new Gtk.Box({ hexpand: true, vexpand: true }),
    }))
  const win = new Astal.Window({
    application: app, gdkmonitor: monitors.find((m) => m.get_connector() === focused) ?? monitors[0], namespace: "auth", cssClasses: ["Auth"],
    layer: Astal.Layer.OVERLAY, exclusivity: Astal.Exclusivity.IGNORE, keymode: Astal.Keymode.EXCLUSIVE, anchor: UP,
    marginTop: TOP - SHADOW, child: card, defaultWidget: allow,
  })
  win.update_property([Gtk.AccessibleProperty.LABEL], [words.title])

  let checking = false
  let gone = false
  const submit = async () => {
    const password = entry.get_text()
    if (!password || checking || gone) return
    checking = true
    entry.set_text("") // what is typed from here on is the next try
    note.set_label("")
    const slow = GLib.timeout_add(GLib.PRIORITY_DEFAULT, CHECK_NOTE, () => (note.set_label("Checking…"), GLib.SOURCE_CONTINUE))
    const v = await ask.check(password).catch((e) => (console.error("auth:", e), { kind: "broken" as const }))
    GLib.source_remove(slow)
    checking = false
    if (gone || v.kind === "open") return
    note.set_label(v.kind === "wrong" ? v.text : "The password couldn’t be checked. Try again.")
    focusField()
  }
  entry.connect("activate", submit)
  allow.connect("clicked", submit)
  cancel.connect("clicked", ask.cancel)
  entry.connect("changed", () => entry.get_text() && !checking && note.set_label(""))
  more.connect("clicked", () => {
    details.set_visible(!details.get_visible())
    more.set_label(details.get_visible() ? "Hide Details" : "Details")
    focusField()
  })
  const keys = new Gtk.EventControllerKey({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
  keys.connect("key-pressed", (_, key) => {
    if (key !== Gdk.KEY_Escape) return false
    ask.cancel()
    return true
  })
  win.add_controller(keys)
  const keyboard = Gdk.Display.get_default()?.get_default_seat()?.get_keyboard()
  const caps = keyboard?.connect("notify::caps-lock-state", () => !checking && note.set_label(keyboard.get_caps_lock_state() ? "Caps Lock is on." : ""))
  if (keyboard?.get_caps_lock_state()) note.set_label("Caps Lock is on.")

  veils.forEach((v) => v.present())
  win.present()
  focusField()

  return () => {
    if (gone) return
    gone = true
    if (caps) keyboard!.disconnect(caps)
    entry.set_text("")
    for (const w of [win, ...veils]) w.destroy()
  }
}

/** The shell answers polkit; KDE's agent does where it can't. */
export function startAuth() {
  if (GLib.getenv("DOCKLAB_DIR")) return // the lab is in the real session, whose agent is the real shell
  const session = GLib.getenv("XDG_SESSION_ID")
  const instead = (why: string) => {
    console.error("auth: not the session's polkit agent:", why)
    // another one is there already, which does the job
    if (!/already exists/.test(why)) execAsync(["hyprctl", "dispatch", `hl.dsp.exec_cmd("${KDE}")`]).catch(console.error)
  }
  if (!session) return instead("no session")
  try {
    startAgent(new GLib.Variant("(sa{sv})", ["unix-session", { "session-id": GLib.Variant.new_string(session) }]), showPrompt, instead)
  } catch (e) {
    instead(String(e))
  }
}

/** `ags request auth <polkit's sentence> [command]`, in the lab only: a prompt nobody asked for, which takes "yes" */
export function authDemo([message = "Authentication is required to mount KINGSTON (/dev/sdb1)", command]: string[]): string {
  if (!GLib.getenv("DOCKLAB_DIR")) return "lab only"
  const wait = (ms: number) => new Promise<void>((done) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => (done(), GLib.SOURCE_REMOVE)))
  const close = showPrompt({
    action: "org.freedesktop.policykit.exec",
    message: command ? `Authentication is needed to run \`${command}' as the super user` : message,
    details: {},
    user: null,
    cancel: () => close(),
    async check(password) {
      await wait(password === "slow" ? 2000 : 150)
      if (password !== "yes") return { kind: "wrong", text: "Wrong password. Try again." }
      close()
      return { kind: "open" }
    },
  })
  return "ok"
}
