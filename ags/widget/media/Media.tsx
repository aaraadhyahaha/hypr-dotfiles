import { Gtk } from "ags/gtk4"
import { Accessor, createBinding, createComputed, createState, For, onCleanup, With } from "ags"
import Pango from "gi://Pango"
import Gio from "gi://Gio"
import AstalMpris from "gi://AstalMpris"
import { MOTION } from "../common/motion"
import { onClass } from "../common/modules"
import { Hairline, PanelRow } from "../bar/status/panelParts"
import { fmtTime, pickPlayer } from "./model"
import { coverCss } from "./coverCss"
import Icon from "../common/Icon"
import { appIcon } from "../common/appIcon"

const PLAYING = AstalMpris.PlaybackStatus.PLAYING

// what the controls show of the current player. They outlive a change of player, so they read this
// instead of binding to one player.
type Controls = {
  playing: boolean
  shuffle: AstalMpris.Shuffle
  loop: AstalMpris.Loop
  canPrevious: boolean
  canNext: boolean
  track: string // "Title — Artist"
}
const NONE: Controls = {
  playing: false,
  shuffle: AstalMpris.Shuffle.UNSUPPORTED,
  loop: AstalMpris.Loop.UNSUPPORTED,
  canPrevious: false,
  canNext: false,
  track: "",
}

function controlsOf(current: Accessor<AstalMpris.Player | null>): Accessor<Controls> {
  const [controls, setControls] = createState(NONE)
  let off = () => {}
  const follow = () => {
    off()
    const p = current.get()
    const read = () =>
      setControls(
        p
          ? {
              playing: p.playbackStatus === PLAYING,
              shuffle: p.shuffleStatus,
              loop: p.loopStatus,
              canPrevious: p.canGoPrevious,
              canNext: p.canGoNext,
              track: [p.title || p.identity, p.artist].filter(Boolean).join(" — "),
            }
          : NONE,
      )
    const ids = p
      ? ["playback-status", "shuffle-status", "loop-status", "can-go-previous", "can-go-next", "title", "artist"].map((n) =>
          p.connect(`notify::${n}`, read),
        )
      : []
    off = () => ids.forEach((id) => p?.disconnect(id))
    read()
  }
  follow()
  const unsub = current.subscribe(follow)
  onCleanup(() => {
    unsub()
    off()
  })
  return controls
}

function Text({ cls, label }: { cls: string; label: Accessor<string> }) {
  return (
    <label
      class={cls}
      xalign={0}
      maxWidthChars={1}
      hexpand
      ellipsize={Pango.EllipsizeMode.END}
      visible={label.as(Boolean)}
      label={label}
    />
  )
}

// cover, title, artist, album · seek, with its times at both ends as the Control Center's sliders have a reading
function Now({ player }: { player: AstalMpris.Player }) {
  const length = createBinding(player, "length")
  const position = createBinding(player, "position")
  const canSeek = createBinding(player, "canSeek")
  const seekable = createComputed(() => canSeek() && length() > 0)
  const cover = createBinding(player, "coverArt")

  return (
    <box class="media-now" orientation={Gtk.Orientation.VERTICAL}>
      <box spacing={12}>
        <box class="cc-cover media-cover" valign={Gtk.Align.CENTER} overflow={Gtk.Overflow.HIDDEN} homogeneous>
          <box visible={cover.as(Boolean)} css={cover.as(coverCss)} />
          <image
            visible={cover.as((c) => !c)}
            pixelSize={32}
            gicon={appIcon(player.entry, player.identity) ?? new Gio.ThemedIcon({ name: "audio-x-generic-symbolic" })}
          />
        </box>
        <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} hexpand>
          <Text cls="cc-title" label={createBinding(player, "title").as((t) => t || player.identity)} />
          <Text cls="cc-sub" label={createBinding(player, "artist").as((a) => a || "")} />
          <Text cls="cc-sub" label={createBinding(player, "album").as((a) => a || "")} />
        </box>
      </box>

      <box class="media-seek" visible={seekable}>
        <label class="cc-sub media-time" xalign={0} label={position.as(fmtTime)} />
        <Gtk.Scale
          hexpand
          valign={Gtk.Align.CENTER}
          drawValue={false}
          $={(self) => {
            const sync = () => {
              self.set_range(0, Math.max(1, player.length))
              self.set_value(player.position)
            }
            sync()
            // subscriptions outlive the scope unless handed to it; the card is rebuilt per player
            onCleanup(position.subscribe(sync))
            onCleanup(length.subscribe(sync))
            // change-value fires only for user input, so syncing never seeks
            self.connect("change-value", (_, _scroll, v) => {
              player.position = v
              return false
            })
          }}
        />
        <label class="cc-sub media-time" xalign={1} label={length.as(fmtTime)} />
      </box>
    </box>
  )
}

// shuffle · previous, play, next · repeat
function Transport({ current, controls }: { current: Accessor<AstalMpris.Player | null>; controls: Accessor<Controls> }) {
  const [always] = createState(true) // the one primary action: always the white button
  const L = AstalMpris.Loop
  const Key = ({ icon, label, on, sensitive, onClick }: {
    icon: string | Accessor<string>
    label: string
    on?: Accessor<boolean>
    sensitive: Accessor<boolean>
    onClick: () => void
  }) => (
    <button
      class={on ? "media-key mode" : "media-key"}
      $={(self) => on && onClass(on)(self)}
      valign={Gtk.Align.CENTER}
      tooltipText={label}
      sensitive={sensitive}
      onClicked={onClick}
    >
      <Icon name={icon} fill={!on} />
    </button>
  )
  return (
    <box class="media-transport" halign={Gtk.Align.CENTER} spacing={12}>
      <Key
        icon="shuffle"
        label="Shuffle"
        on={controls.as((c) => c.shuffle === AstalMpris.Shuffle.ON)}
        sensitive={controls.as((c) => c.shuffle !== AstalMpris.Shuffle.UNSUPPORTED)}
        onClick={() => current.get()?.shuffle()}
      />
      <Key
        icon="skip_previous"
        label="Previous"
        sensitive={controls.as((c) => c.canPrevious)}
        onClick={() => current.get()?.previous()}
      />
      <button
        class="cc-play"
        $={onClass(always)}
        valign={Gtk.Align.CENTER}
        widthRequest={40}
        heightRequest={40}
        tooltipText={controls.as((c) => (c.playing ? "Pause" : "Play"))}
        onClicked={() => current.get()?.play_pause()}
      >
        <Icon name={controls.as((c) => (c.playing ? "pause" : "play_arrow"))} fill />
      </button>
      <Key
        icon="skip_next"
        label="Next"
        sensitive={controls.as((c) => c.canNext)}
        onClick={() => current.get()?.next()}
      />
      <Key
        icon={controls.as((c) => (c.loop === L.TRACK ? "repeat_one" : "repeat"))}
        label="Repeat"
        on={controls.as((c) => c.loop === L.TRACK || c.loop === L.PLAYLIST)}
        sensitive={controls.as((c) => c.loop !== L.UNSUPPORTED)}
        onClick={() => current.get()?.loop()}
      />
    </box>
  )
}

export const MEDIA_MENU = { class: "media-panel" }

// The current player, and the modules that show it in its panel on the menu bar (bar/status/corner.ts)
export function mediaState() {
  const mpris = AstalMpris.get_default()
  const players = createBinding(mpris, "players")
  const [preferred, setPreferred] = createState("")

  // playback status changes don't touch the list, so re-pick on each player's status too
  const [tick, setTick] = createState(0)
  const watch = (list: AstalMpris.Player[]) =>
    list.forEach((p) => p.connect("notify::playback-status", () => setTick(tick.get() + 1)))
  watch(players.get())
  mpris.connect("player-added", (_, p: AstalMpris.Player) => watch([p]))

  let last: string | undefined
  const current = createComputed(() => {
    tick()
    const p = pickPlayer(players(), preferred(), last)
    last = p?.busName
    return p
  })

  const controls = controlsOf(current)
  let lastScroll = 0
  const scroll = (dy: number) => {
    const now = Date.now()
    if (dy === 0 || now - lastScroll < MOTION.base) return
    lastScroll = now
    const p = current.get()
    dy > 0 ? p?.next() : p?.previous()
  }

  const modules = () => [
    // the box outlives its player, so the panel keeps its width
    <box orientation={Gtk.Orientation.VERTICAL} widthRequest={270}>
      <With value={current}>{(player) => player && <Now player={player} />}</With>
    </box>,
    <Hairline />,
    <Transport current={current} controls={controls} />,
    // which player, once there is a choice
    <box orientation={Gtk.Orientation.VERTICAL} visible={players.as((l) => l.length > 1)}>
      <Hairline />
      <box orientation={Gtk.Orientation.VERTICAL}>
        <For each={players}>
          {(p) => (
            <PanelRow
              icon="music_note"
              text={p.identity}
              on={current.as((c) => c === p)}
              onClick={() => setPreferred(p.busName)}
            />
          )}
        </For>
      </box>
    </box>,
  ]
  return { current, controls, scroll, playPause: () => current.get()?.play_pause(), modules }
}
