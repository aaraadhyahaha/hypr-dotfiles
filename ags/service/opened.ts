import GLib from "gi://GLib"

// The user just opened something from the shell. If the app was running already, all it can do is ask for
// attention: Hyprland lets no app take the focus by itself. That request is honoured (dock/service.ts).

let at = -Infinity
const now = () => GLib.get_monotonic_time() / 1000

/** call it right before launching an app, or opening a file or a link */
export const opened = () => void (at = now())

/** ms since then */
export const sinceOpened = () => now() - at

/** one opening brings one window forward */
export const answered = () => void (at = -Infinity)
