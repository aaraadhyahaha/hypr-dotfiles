import { Gtk } from "ags/gtk4"
import { createBinding, createComputed, onCleanup, With } from "ags"
import Pango from "gi://Pango"
import AstalMpris from "gi://AstalMpris"
import { pickPlayer } from "../../media/model"
import { coverCss } from "../../media/coverCss"
import Icon from "../../common/Icon"
import { appIcon } from "../../common/appIcon"
import { setTone, toneOfFile } from "../../common/bloom"

function Mini({ player }: { player: AstalMpris.Player }) {
  const cover = createBinding(player, "coverArt")
  const icon = appIcon(player.entry, player.identity)
  const playing = createBinding(player, "playbackStatus").as(
    (s) => s === AstalMpris.PlaybackStatus.PLAYING,
  )
  const artist = createBinding(player, "artist").as((a) =>
    a ? `${a} · ${player.identity}` : player.identity,
  )

  return (
    <box
      class="cc-media"
      spacing={10}
      $={(self) => {
        const tone = () => setTone(self, toneOfFile(cover.get()))
        tone()
        onCleanup(cover.subscribe(tone))
      }}
    >
      <box class="cc-cover" valign={Gtk.Align.CENTER} overflow={Gtk.Overflow.HIDDEN}>
        <box widthRequest={44} visible={cover.as(Boolean)} css={cover.as(coverCss)} />
        <box hexpand halign={Gtk.Align.CENTER} visible={cover.as((c) => !c)}>
          {icon ? (
            <image gicon={icon} pixelSize={32} />
          ) : (
            <Icon name="music_note" fill class="cc-cover-fallback" />
          )}
        </box>
      </box>
      <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} hexpand spacing={3}>
        <label
          class="cc-name"
          xalign={0}
          maxWidthChars={18}
          ellipsize={Pango.EllipsizeMode.END}
          label={createBinding(player, "title").as((t) => t || player.identity)}
        />
        <label
          class="cc-media-artist"
          xalign={0}
          maxWidthChars={22}
          ellipsize={Pango.EllipsizeMode.END}
          label={artist}
        />
      </box>
      <button class="bloom-round" valign={Gtk.Align.CENTER} onClicked={() => player.previous()}>
        <Icon name="skip_previous" fill />
      </button>
      <button class="cc-media-play" valign={Gtk.Align.CENTER} onClicked={() => player.play_pause()}>
        <Icon name={playing.as((p) => (p ? "pause" : "play_arrow"))} fill />
      </button>
      <button class="bloom-round" valign={Gtk.Align.CENTER} onClicked={() => player.next()}>
        <Icon name="skip_next" fill />
      </button>
    </box>
  )
}

// the playing player, else the first; hidden with no player
export default function MediaMini() {
  const players = createBinding(AstalMpris.get_default(), "players")
  const current = createComputed(() => pickPlayer(players()))

  return (
    <box visible={current.as(Boolean)} orientation={Gtk.Orientation.VERTICAL}>
      <With value={current}>{(p) => p && <Mini player={p} />}</With>
    </box>
  )
}
