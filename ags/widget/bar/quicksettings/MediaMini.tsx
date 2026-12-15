import { Gtk } from "ags/gtk4"
import { Accessor, createBinding, createComputed, With } from "ags"
import Pango from "gi://Pango"
import AstalMpris from "gi://AstalMpris"
import { pickPlayer } from "../../media/model"
import { coverCss } from "../../media/coverCss"
import Icon from "../../common/Icon"
import { appIcon } from "../../common/appIcon"
import { CELL, GAP } from "./cc"

const SIZE = CELL * 2 + GAP

function Text({ label, cls }: { label: string | Accessor<string>; cls: string }) {
  return (
    <label class={cls} xalign={0} maxWidthChars={14} ellipsize={Pango.EllipsizeMode.END} label={label} />
  )
}

function Player({ player }: { player: AstalMpris.Player | null }) {
  const cover = player && createBinding(player, "coverArt")
  const icon = player && appIcon(player.entry, player.identity)

  return (
    <box orientation={Gtk.Orientation.VERTICAL} vexpand>
      <box class="cc-cover" halign={Gtk.Align.START} overflow={Gtk.Overflow.HIDDEN}>
        {cover && <box widthRequest={44} visible={cover.as(Boolean)} css={cover.as(coverCss)} />}
        <box hexpand halign={Gtk.Align.CENTER} visible={cover ? cover.as((c) => !c) : true}>
          {icon ? <image gicon={icon} pixelSize={32} /> : <Icon name="music_note" fill class="cc-cover-fallback" />}
        </box>
      </box>
      <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.END} vexpand>
        <Text
          cls="cc-title"
          label={player ? createBinding(player, "title").as((t) => t || player.identity) : "Not Playing"}
        />
        {player && (
          <Text cls="cc-sub" label={createBinding(player, "artist").as((a) => a || player.identity)} />
        )}
      </box>
      <box class="cc-transport" homogeneous sensitive={player !== null}>
        <button tooltipText="Previous" onClicked={() => player?.previous()}>
          <Icon name="skip_previous" fill />
        </button>
        <button tooltipText="Play or Pause" onClicked={() => player?.play_pause()}>
          <Icon
            name={
              player
                ? createBinding(player, "playbackStatus").as((s) =>
                    s === AstalMpris.PlaybackStatus.PLAYING ? "pause" : "play_arrow",
                  )
                : "play_arrow"
            }
            fill
          />
        </button>
        <button tooltipText="Next" onClicked={() => player?.next()}>
          <Icon name="skip_next" fill />
        </button>
      </box>
    </box>
  )
}

// the playing player, else the first. The module keeps its place with no player, so nothing moves.
export default function MediaMini() {
  const players = createBinding(AstalMpris.get_default(), "players")
  const current = createComputed(() => pickPlayer(players()))

  // this box is the module (a glass shape, so it must stay); the player inside is replaced
  return (
    <box class="cc-mod cc-media" orientation={Gtk.Orientation.VERTICAL} widthRequest={SIZE} heightRequest={SIZE}>
      <With value={current}>{(p) => <Player player={p} />}</With>
    </box>
  )
}
