// The dock: magnification under the pointer, and a minimized window pours into it.
;(() => {
  const { $, $$, el, state, set } = T
  const dock = $("#dock")
  const bg = el("div", "dock-bg")
  const row = el("div", "dock-items")
  const tip = el("div", "tip")
  tip.hidden = true
  tip.setAttribute("aria-hidden", "true")
  dock.append(bg, row, tip)

  const APPS = (T.APPS = [
    { id: "search", name: "Launcher", sym: "search", cls: "search coarse" },
    { id: "files", name: "Files", win: "files" },
    { id: "firefox", name: "Firefox", cls: "wide" },
    { id: "kitty", name: "kitty", win: "kitty" },
    { id: "zed", name: "Zed", win: "code", cls: "wide" },
    { id: "obsidian", name: "Obsidian", cls: "wide" },
    { id: "papers", name: "Papers", cls: "wide" },
    { id: "clocks", name: "Clocks", cls: "wide" },
    { id: "weather", name: "Weather", cls: "wide" },
    { sep: true },
    { id: "system", name: "Settings" },
    { sep: true, id: "mini" },
    { id: "folder-download", name: "Downloads" },
    { id: "trash", name: "Trash", cls: "wide" },
  ])

  const button = (a) => {
    const b = el("button", "d " + (a.cls || ""), a.sym ? T.icon(a.sym) : T.img(a.id))
    b.type = "button"
    b.setAttribute("aria-label", a.name)
    b.dataset.name = a.name
    b.dataset.id = a.id
    return b
  }
  for (const a of APPS) {
    if (a.sep) {
      const s = el("span", "dsep")
      if (a.id) s.dataset.id = a.id
      row.append(s)
    } else row.append(button(a))
  }

  const running = new Set(["files", "kitty", "zed"])
  const dots = () => $$(".d", row).forEach((b) => b.classList.toggle("run", running.has(b.dataset.id)))
  dots()

  const hop = (b) => {
    if (T.still()) return
    b.classList.remove("hop")
    void b.offsetWidth
    b.classList.add("hop")
  }

  // ── what each one does
  function launch(id, b) {
    const a = APPS.find((x) => x.id === id)
    if (id === "search") return T.launcher()
    if (id === "system") return running.add("system"), dots(), T.go(3)
    if (id === "folder-download") return toggleStack(b)
    if (id === "trash") return T.toast("Trash is empty", "Nothing to put back.", "trash")
    if (id === "clocks") {
      set({ focusLen: 1500, focusLeft: 1500, focusOn: true })
      return T.toast("Focus started", "25 minutes. It is counting in the bar.", "clocks")
    }
    if (id === "weather") return T.toast("Clear this evening", "Low of 4° tonight, light breeze.", "weather")
    if (a.win) return T.openWindow(a.win)
    b && hop(b)
    T.toast(a.name, "Opens on the real desktop. Not part of this demo.", id)
  }
  T.launch = launch
  row.addEventListener("click", (e) => {
    const b = e.target.closest(".d")
    if (!b) return
    T.closeMenus?.()
    if (b.dataset.win) return T.restore(b.dataset.win)
    launch(b.dataset.id, b)
  })

  // ── folder stack
  let stack = null
  T.closeStack = () => {
    stack?.remove()
    stack = null
  }
  function toggleStack(b) {
    if (stack) return T.closeStack()
    const files = [["image", "slate-print.jpg"], ["image", "amber-print.jpg"], ["image", "wave-print.jpg"], ["text", "packing-list.txt"]]
    stack = el("div", "stack", `<header>Downloads <span>4 items</span></header><ul>${files.map(([i, n]) => `<li>${T.img(i)}${n}</li>`).join("")}</ul><button type="button" class="btn open">Open in Files</button>`)
    stack.setAttribute("role", "dialog")
    stack.setAttribute("aria-label", "Downloads")
    document.body.append(stack)
    const r = b.getBoundingClientRect()
    const w = stack.offsetWidth, h = stack.offsetHeight
    let x = r.left + r.width / 2 - w / 2, y = r.top - h - 14
    if (state.dockPos === "left") (x = r.right + 14), (y = r.top - h / 2)
    if (state.dockPos === "right") (x = r.left - w - 14), (y = r.top - h / 2)
    stack.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + "px"
    stack.style.top = Math.max(36, Math.min(y, innerHeight - h - 8)) + "px"
    $(".open", stack).onclick = () => (T.closeStack(), T.openWindow("files"))
    $(".open", stack).focus({ preventScroll: true })
  }
  addEventListener("pointerdown", (e) => stack && !stack.contains(e.target) && !e.target.closest(".d[data-id='folder-download']") && T.closeStack())

  // ── magnification. Resting centres are measured once; the items then move by transform only
  const horizontal = () => state.dockPos === "bottom"
  let rest = null
  const measure = () => {
    const kids = [...row.children].filter((k) => k.offsetParent)
    const r = row.getBoundingClientRect()
    rest = { kids, origin: horizontal() ? r.left : r.top, c: kids.map((k) => (horizontal() ? k.offsetLeft + k.offsetWidth / 2 : k.offsetTop + k.offsetHeight / 2)), length: horizontal() ? row.offsetWidth : row.offsetHeight }
  }
  function magnify(at) {
    if (!state.magnify || T.still() || T.narrow()) return
    if (!rest) measure()
    const p = at - rest.origin
    const s = T.dockIcon()
    const reach = s * 2.6
    const max = state.amount / 100 - 1
    const scale = rest.kids.map((k, i) => {
      if (!k.classList.contains("d")) return 1
      const d = Math.abs(p - rest.c[i])
      return d >= reach ? 1 : 1 + max * Math.cos((d / reach) * (Math.PI / 2)) ** 2
    })
    const extra = scale.map((v) => (v - 1) * s)
    const total = extra.reduce((a, b) => a + b, 0)
    // grow around the pointer: what is left of it moves left, what is right moves right
    let before = 0
    let share = 0
    rest.kids.forEach((k, i) => {
      const f = Math.max(0, Math.min(1, (p - (rest.c[i] - s / 2)) / s))
      share += extra[i] * f
    })
    rest.kids.forEach((k, i) => {
      const off = before + extra[i] / 2 - share
      before += extra[i]
      k.style.transform = horizontal() ? `translateX(${off}px) scale(${scale[i]})` : `translateY(${off}px) scale(${scale[i]})`
    })
    const grow = (rest.length + total) / rest.length
    const shift = total / 2 - share
    bg.style.transform = horizontal() ? `translateX(${shift}px) scaleX(${grow})` : `translateY(${shift}px) scaleY(${grow})`
    // the name sits over the item under the pointer
    let near = -1, best = s * 0.7
    rest.kids.forEach((k, i) => k.classList.contains("d") && Math.abs(p - rest.c[i]) < best && ((best = Math.abs(p - rest.c[i])), (near = i)))
    if (near >= 0) name(rest.kids[near], scale[near])
    else tip.hidden = true
  }
  function name(k, scale = 1) {
    tip.hidden = false
    tip.textContent = k.dataset.name
    const m = /translate[XY]\((-?[\d.]+)px/.exec(k.style.transform)
    const off = m ? +m[1] : 0
    const up = (scale - 1) * state.dockSize
    if (horizontal()) {
      tip.style.left = k.offsetLeft + k.offsetWidth / 2 + off + "px"
      tip.style.top = ""
      tip.style.bottom = `calc(100% + ${6 + up}px)`
      tip.style.right = ""
    } else {
      tip.style.bottom = ""
      tip.style.top = k.offsetTop + k.offsetHeight / 2 + off + "px"
      tip.style.left = state.dockPos === "left" ? `calc(100% + ${6 + up}px)` : ""
      tip.style.right = state.dockPos === "right" ? `calc(100% + ${6 + up}px)` : ""
    }
  }
  const ease = (on) => [bg, ...row.children].forEach((k) => (k.style.transition = on ? "transform var(--base) var(--std)" : ""))
  function relax() {
    ease(true)
    ;[bg, ...row.children].forEach((k) => (k.style.transform = ""))
    tip.hidden = true
  }
  let entered = 0
  dock.addEventListener("pointerenter", (e) => {
    if (e.pointerType !== "mouse") return
    rest = null
    ease(true)
    clearTimeout(entered)
    entered = setTimeout(() => ease(false), 160)
  })
  dock.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return
    const at = horizontal() ? e.clientX : e.clientY
    magnify(at)
    if (!state.magnify) {
      const b = e.target.closest(".d")
      b ? name(b) : (tip.hidden = true)
    }
  })
  dock.addEventListener("pointerleave", relax)
  dock.addEventListener("focusin", (e) => {
    const b = e.target.closest(".d")
    if (!b || !b.matches(":focus-visible")) return
    rest = null
    ease(true)
    measure()
    magnify(rest.origin + rest.c[rest.kids.indexOf(b)])
    if (!state.magnify || T.still()) name(b)
  })
  dock.addEventListener("focusout", (e) => !dock.contains(e.relatedTarget) && relax())
  dock.addEventListener("keydown", (e) => {
    const list = $$(".d", row).filter((b) => b.offsetParent)
    const i = list.indexOf(document.activeElement)
    const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]
    if (d && i >= 0) {
      e.preventDefault()
      list[(i + d + list.length) % list.length].focus()
    }
    if (e.key === "Escape") document.activeElement.blur()
  })
  T.focusDock = () => $$(".d", row).find((b) => b.offsetParent)?.focus()

  // on a side of a short window the icons shrink until the whole dock fits
  T.dockIcon = () => {
    if (T.narrow()) return 48
    if (horizontal()) return state.dockSize
    const kids = [...row.children].filter((k) => k.offsetParent || k.offsetHeight), icons = kids.filter((k) => k.classList.contains("d")).length
    const other = (kids.length - 1) * 6 + 14 + (kids.length - icons) * 7
    return Math.max(24, Math.min(state.dockSize, Math.floor((innerHeight - 28 - 20 - other) / icons)))
  }
  const apply = () => {
    dock.classList.toggle("left", state.dockPos === "left")
    dock.classList.toggle("right", state.dockPos === "right")
    dock.style.setProperty("--s", T.dockIcon() + "px")
    rest = null
    relax()
  }
  apply()
  T.on((k) => k.some((x) => x.startsWith("dock") || x === "magnify") && apply())
  addEventListener("resize", apply)

  // ── minimize: the window pours into its tile in the dock, and comes back the same way
  const win = (id) => $(`[data-win="${id}"]`)
  const ICON = { files: "files", kitty: "kitty", code: "zed" }
  T.minimized = new Map()
  const box = (n) => {
    const r = n.getBoundingClientRect()
    return { x: r.left, y: r.top, w: r.width, h: r.height }
  }
  // where a window rests, even while its workspace is still sliding in
  const atRest = (w) => {
    const r = box(w)
    r.x -= w.closest(".ws").getBoundingClientRect().left
    return r
  }
  // the other icons glide to where a new or a leaving tile puts them
  const place = () => new Map([...row.children].map((k) => [k, horizontal() ? k.offsetLeft - dock.offsetWidth / 2 : k.offsetTop - dock.offsetHeight / 2]))
  function glide(change) {
    if (T.still() || !T.desk()) return change()
    const was = place(), size = horizontal() ? dock.offsetWidth : dock.offsetHeight
    change()
    dock.style.setProperty("--s", T.dockIcon() + "px")
    const now = place(), by = ((horizontal() ? dock.offsetWidth : dock.offsetHeight) - size) / 2
    const o = { duration: 320, easing: T.CSS.std, composite: "add" }
    for (const [k, v] of now) if (was.has(k) && was.get(k) !== v) k.animate([{ transform: horizontal() ? `translateX(${was.get(k) - v}px)` : `translateY(${was.get(k) - v}px)` }, { transform: "translate(0)" }], o)
    if (by) bg.animate([horizontal() ? { left: by + "px", right: by + "px" } : { top: by + "px", bottom: by + "px" }, horizontal() ? { left: 0, right: 0 } : { top: 0, bottom: 0 }], { ...o, composite: "replace" })
  }
  // what the tile shows: the window itself, small
  function thumbOf(tile, img) {
    const c = $("canvas", tile), d = devicePixelRatio, s = T.dockIcon() - 4
    const k = Math.min(s / img.width, s / img.height)
    const w = img.width * k, h = img.height * k
    c.width = Math.round(w * d * 1.5)
    c.height = Math.round(h * d * 1.5)
    Object.assign(c.style, { width: w + "px", height: h + "px" })
    const x = c.getContext("2d")
    x.imageSmoothingQuality = "high"
    x.drawImage(img, 0, 0, c.width, c.height)
  }

  const shots = new Map(), busy = new Set()
  T.minimize = async (w, shut) => {
    if (!w) return
    const id = w.dataset.win
    if (!ICON[id]) return T.toast("This one stays", "Try it on the three windows of workspace 2.")
    if (T.minimized.has(id) || busy.has(id)) return
    if (state.ws !== 1) return T.go(1)
    const moves = T.desk() && !T.still()
    T.allOpen?.()
    if (shut) {
      running.delete(ICON[id])
      dots()
      const away = () => {
        T.minimized.set(id, null)
        w.hidden = true
        T.tile()
      }
      if (!moves) return away()
      busy.add(id)
      // out the way it came in: down past the bottom edge
      w.animate([{ transform: "none" }, { transform: `translateY(${innerHeight - box(w).y}px)` }], { duration: 200, easing: T.CSS.out }).onfinish = () => (busy.delete(id), away())
      return
    }
    let img = null
    if (moves) {
      busy.add(id)
      img = await Promise.race([T.snapshot(w).catch(() => null), new Promise((r) => setTimeout(r, 400, null))])
      busy.delete(id)
    }
    const from = box(w)
    const tile = el("button", "d mini", `<canvas class="thumb"></canvas>${T.img(ICON[id])}`)
    tile.type = "button"
    tile.dataset.win = id
    tile.dataset.name = w.dataset.app
    tile.setAttribute("aria-label", `Restore ${w.dataset.app}`)
    if (img) {
      shots.set(id, img)
      thumbOf(tile, img)
    } else tile.classList.add("plain")
    glide(() => row.insertBefore(tile, $('[data-id="mini"]', row)))
    rest = null
    T.minimized.set(id, tile)
    T.tile()
    if (!moves) return
    if (img) return T.pour(id, 1, { img, win: from, icon: box($("canvas", tile)), side: horizontal() ? "" : state.dockPos, tile })
    tile.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 })
  }
  T.restore = (id) => {
    const w = win(id)
    if (!T.minimized.has(id)) return
    const tile = T.minimized.get(id), img = shots.get(id)
    const at = tile && $("canvas", tile) && box($("canvas", tile))
    T.minimized.delete(id)
    shots.delete(id)
    running.add(ICON[id])
    dots()
    if (tile) glide(() => tile.remove())
    tip.hidden = true
    rest = null
    const pours = img && at && T.desk() && !T.still()
    w.pouring = !!pours
    T.go(1)
    T.allOpen?.()
    T.tile()
    T.focusWin(w)
    if (!pours) return
    w.style.visibility = "hidden"
    const show = () => {
      w.pouring = false
      w.style.visibility = ""
    }
    T.pour(id, -1, { img, win: atRest(w), icon: at, side: horizontal() ? "" : state.dockPos, done: show, cancel: show })
  }
  T.openWindow = (id) => {
    if (T.minimized.has(id)) return T.restore(id)
    T.go(1)
    T.allOpen?.()
    T.focusWin(win(id))
    if (!T.desk()) win(id).scrollIntoView({ block: "center" })
  }
})()
