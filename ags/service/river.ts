import Gio from "gi://Gio"
import GLib from "gi://GLib"
import type { Message } from "../widget/river/riverModel.ts"

// The feed of River, the dictation service (svc.river, ~/Projects/river). River connects here when a dictation starts
// and says in a notification what it would have said here when nobody listens. One JSON message per line.

const PATH = `${GLib.get_user_runtime_dir()}/river-pill.sock`

/** `gone`: River went away, whatever was going on is over */
export function listenToRiver(heard: (m: Message) => void, gone: () => void) {
  try {
    // left behind by a shell that didn't end properly
    if (GLib.file_test(PATH, GLib.FileTest.EXISTS)) GLib.unlink(PATH)
    const service = new Gio.SocketService()
    service.add_address(Gio.UnixSocketAddress.new(PATH), Gio.SocketType.STREAM, Gio.SocketProtocol.DEFAULT, null)
    let current: Gio.SocketConnection | null = null
    service.connect("incoming", (_s, connection) => {
      current = connection // a River that was restarted takes over from the one before
      const lines = new Gio.DataInputStream({ baseStream: connection.get_input_stream() })
      const next = () =>
        lines.read_line_async(GLib.PRIORITY_DEFAULT, null, (_l, r) => {
          let line: string | null = null
          try {
            line = lines.read_line_finish_utf8(r)[0]
          } catch (e) {
            console.error("river: feed unreadable", e)
          }
          if (line === null) {
            connection.close(null)
            if (current !== connection) return
            current = null
            return gone()
          }
          try {
            if (current === connection) heard(JSON.parse(line))
          } catch (e) {
            console.error("river: a message failed", e)
          }
          next()
        })
      next()
      return true
    })
    service.start()
    keep = service
  } catch (e) {
    console.error("river: no feed, it will use notifications", e)
  }
}
// a service nobody holds is collected
let keep: Gio.SocketService | null = null
