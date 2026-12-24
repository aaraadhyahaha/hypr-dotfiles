import { Gtk } from "ags/gtk4"
import { For } from "ags"
import { MOTION } from "../../common/motion"
import { focusSpace, scratchpad, spaces, toggleScratchpad } from "./workspaces"

// The workspace pips (bar.menubar): full-height cells that touch, each with a dot in it.
// A press acts at once, as on the titles.

function Pip({ class: cls, onPress, visible = true, tooltipText = "" }: {
  class: JSX.IntrinsicElements["box"]["class"]
  onPress: () => void
  visible?: JSX.IntrinsicElements["box"]["visible"]
  tooltipText?: string
}) {
  return (
    <box class={cls} visible={visible} tooltipText={tooltipText}>
      <Gtk.GestureClick button={1} onPressed={onPress} />
      <box class="dot" hexpand halign={Gtk.Align.CENTER} valign={Gtk.Align.CENTER} />
    </box>
  )
}

export default function Pips() {
  const cls = (id: number) =>
    spaces.as((all) => {
      const s = all.find((x) => x.id === id)
      return ["mb-pip", s?.active && "on", s?.occupied && "used", s?.urgent && "urgent"].filter(Boolean).join(" ")
    })
  let lastScroll = 0

  return (
    <box class="mb-pips">
      <Gtk.EventControllerScroll
        flags={Gtk.EventControllerScrollFlags.VERTICAL}
        onScroll={(_, _dx, dy) => {
          const now = Date.now()
          if (dy === 0 || now - lastScroll < MOTION.fast) return
          lastScroll = now
          focusSpace(dy > 0 ? "e+1" : "e-1")
        }}
      />
      {/* first: the numbered pips stay where they are when it comes and goes */}
      <Pip class="mb-pip special" visible={scratchpad} tooltipText="Scratchpad" onPress={toggleScratchpad} />
      <For each={spaces.as((all) => all.map((s) => s.id))}>
        {(id: number) => <Pip class={cls(id)} onPress={() => focusSpace(`${id}`)} />}
      </For>
    </box>
  )
}
