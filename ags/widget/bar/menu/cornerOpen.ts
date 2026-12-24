import { createState } from "ags"
import type { MenuHost } from "./types"

// True while a menu or panel hangs from the right half of a menu bar, where the toasts are.

const [cornerOpen, setCornerOpen] = createState(false)
export { cornerOpen }

const onLeft = (id: string) => id === "logo" || id === "app" || id === "window" || id.startsWith("menu:")
const open = new Set<MenuHost>()

export function watchCorner(host: MenuHost) {
  host.openId.subscribe(() => {
    const id = host.openId.peek()
    if (id !== null && !onLeft(id)) open.add(host)
    else open.delete(host)
    setCornerOpen(open.size > 0)
  })
}
