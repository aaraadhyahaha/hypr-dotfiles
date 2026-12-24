import { Gtk } from "ags/gtk4"
import { Accessor, createBinding, createComputed, createState, For, onCleanup, With } from "ags"
import Pango from "gi://Pango"
import Gio from "gi://Gio"
import AstalMpris from "gi://AstalMpris"
import { MOTION } from "../common/motion"
import { ModulePopover, Ring, Round, cells, onClass } from "../common/modules"
import { CELL, GAP } from "../bar/quicksettings/cc"
import { fmtTime, pickPlayer } from "./model"
import { coverCss } from "./coverCss"
import Icon from "../common/Icon"
import { appIcon } from "../common/appIcon"

const PLAYING = AstalMpris.PlaybackStatus.PLAYING

// what the controls show of the current player. They are glass shapes, which must outlive a change
// of player, so they read this instead of binding to one player.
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

// cover, title, artist, album · seek
function Now({ player }: { player: AstalMpris.Player }) {
  const length = createBinding(player, "length")
  const position = createBinding(player, "position")
  const canSeek = createBinding(player, "canSeek")
  const seekable = createComputed(() => canSeek() && length() > 0)
  const cover = createBinding(player, "coverArt")

  return (
    <box orientation={Gtk.Orientation.VERTICAL} spacing={12}>
      <box spacing={14}>
        <box class="cc-cover media-cover" valign={Gtk.Align.CENTER} overflow={Gtk.Overflow.HIDDEN} homogeneous>
          <box visible={cover.as(Boolean)} css={cover.as(coverCss)} />
          <image
            visible={cover.as((c) => !c)}
            pixelSize={40}
            gicon={appIcon(player.entry, player.identity) ?? new Gio.ThemedIcon({ name: "audio-x-generic-symbolic" })}
          />
        </box>
        <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} hexpand spacing={2}>
          <Text cls="media-title" label={createBinding(player, "title").as((t) => t || player.identity)} />
          <Text cls="cc-sub" label={createBinding(player, "artist").as((a) => a || "")} />
          <Text cls="cc-sub" label={createBinding(player, "album").as((a) => a || "")} />
        </box>
      </box>

      <box orientation={Gtk.Orientation.VERTICAL} visible={seekable}>
        <Gtk.Scale
          class="cc-scale"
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
        <box>
          <label class="cc-sub media-time" hexpand xalign={0} label={position.as(fmtTime)} />
          <label class="cc-sub media-time" xalign={1} label={length.as(fmtTime)} />
        </box>
      </box>
    </box>
  )
}

// shuffle · previous, play, next · repeat
function Transport({ current, controls }: { current: Accessor<AstalMpris.Player | null>; controls: Accessor<Controls> }) {
  const [on] = createState(true) // the one primary action: always the white button
  const L = AstalMpris.Loop
  return (
    <box spacing={GAP}>
      <Round
        icon="shuffle"
        label="Shuffle"
        on={controls.as((c) => c.shuffle === AstalMpris.Shuffle.ON)}
        sensitive={controls.as((c) => c.shuffle !== AstalMpris.Shuffle.UNSUPPORTED)}
        onClick={() => current.get()?.shuffle()}
      />
      <box class="cc-mod cc-capsule media-transport" widthRequest={cells(2)} heightRequest={CELL} homogeneous>
        <button
          class="media-skip"
          valign={Gtk.Align.CENTER}
          halign={Gtk.Align.CENTER}
          tooltipText="Previous"
          sensitive={controls.as((c) => c.canPrevious)}
          onClicked={() => current.get()?.previous()}
        >
          <Icon name="skip_previous" fill />
        </button>
        <button
          class="cc-play"
          $={onClass(on)}
          valign={Gtk.Align.CENTER}
          halign={Gtk.Align.CENTER}
          widthRequest={50}
          heightRequest={50}
          tooltipText={controls.as((c) => (c.playing ? "Pause" : "Play"))}
          onClicked={() => current.get()?.play_pause()}
        >
          <Icon name={controls.as((c) => (c.playing ? "pause" : "play_arrow"))} fill />
        </button>
        <button
          class="media-skip"
          valign={Gtk.Align.CENTER}
          halign={Gtk.Align.CENTER}
          tooltipText="Next"
          sensitive={controls.as((c) => c.canNext)}
          onClicked={() => current.get()?.next()}
        >
          <Icon name="skip_next" fill />
        </button>
      </box>
      <Round
        icon={controls.as((c) => (c.loop === L.TRACK ? "repeat_one" : "repeat"))}
        label="Repeat"
        on={controls.as((c) => c.loop === L.TRACK || c.loop === L.PLAYLIST)}
        sensitive={controls.as((c) => c.loop !== L.UNSUPPORTED)}
        onClick={() => current.get()?.loop()}
      />
    </box>
  )
}

// the pill's lead: how far the track is, or a note when the player has no length (a live stream)
function Progress({ player }: { player: AstalMpris.Player }) {
  const length = createBinding(player, "length")
  const position = createBinding(player, "position")
  return (
    <box valign={Gtk.Align.CENTER}>
      <box visible={length.as((l) => l > 0)}>
        <Ring
          size={16}
          line={2.5}
          frac={() => (player.length > 0 ? player.position / player.length : 0)}
          on={position}
        />
      </box>
      <box visible={length.as((l) => l <= 0)}>
        <Icon name="music_note" fill />
      </box>
    </box>
  )
}

export const MEDIA_MENU = { class: "media-panel", height: 330 }

// The current player, and the modules that show it: for the popover below or a panel of the menu bar
// (bar/status/corner.ts)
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
    // the card outlives its player: it is the glass shape
    <box class="cc-mod cc-card" orientation={Gtk.Orientation.VERTICAL} widthRequest={cells(4)}>
      <With value={current}>{(player) => player && <Now player={player} />}</With>
    </box>,
    <Transport current={current} controls={controls} />,
    <box class="cc-mod cc-capsule media-players" homogeneous visible={players.as((l) => l.length > 1)}>
      <For each={players}>
        {(p) => (
          <button class="cc-seg" $={onClass(current.as((c) => c === p))} onClicked={() => setPreferred(p.busName)}>
            <label maxWidthChars={12} ellipsize={Pango.EllipsizeMode.END} label={p.identity} />
          </button>
        )}
      </For>
    </box>,
  ]
  return { current, controls, scroll, playPause: () => current.get()?.play_pause(), modules }
}

// Bar pill for whatever is playing; hidden when no player is running.
// The menubutton and popover persist; only their contents follow the current player,
// so switching players or pausing never closes an open popover.
export default function Media() {
  const { current, controls, scroll, playPause, modules } = mediaState()

  return (
    <box visible={current.as(Boolean)}>
      <menubutton class={controls.as((c) => (c.playing ? "media-pill" : "media-pill paused"))}>
        <box>
          <Gtk.EventControllerScroll
            flags={Gtk.EventControllerScrollFlags.VERTICAL}
            onScroll={(_, _dx, dy) => scroll(dy)}
          />
          <Gtk.GestureClick button={2} onPressed={playPause} />
          <With value={current}>
            {(player) => {
              if (!player) return
              const title = createBinding(player, "title")
              const artist = createBinding(player, "artist")
              // the track's name is in the popover and the Control Center; here only on hover
              return (
                <box
                  tooltipText={createComputed(() =>
                    [title() || player.identity, artist()].filter(Boolean).join(" — "),
                  )}
                >
                  <Progress player={player} />
                </box>
              )
            }}
          </With>
        </box>
        <ModulePopover {...MEDIA_MENU}>
          {modules()}
        </ModulePopover>
      </menubutton>
    </box>
  )
}
