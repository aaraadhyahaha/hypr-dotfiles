// The things inside the windows: tiles, terminal, files, widgets, launcher, Settings, pictures.
;(() => {
  const { $, $$, el, icon, state, set } = T

  // ── focus: the menu bar follows the focused window
  const wins = $$("[data-win]")
  let focused = null
  T.focusWin = (w) => {
    focused = w
    wins.forEach((x) => x.classList.toggle("focused", x === w))
    if (w) set({ app: w.dataset.app })
  }
  T.focused = () => (focused && !focused.hidden && focused.closest(".ws") === $$(".ws")[state.ws] ? focused : null)
  T.tileable = (w) => !!w && ['files', 'kitty', 'code'].includes(w.dataset.win)
  wins.forEach((w) => {
    w.addEventListener("pointerdown", () => T.focusWin(w))
    w.addEventListener("focusin", () => T.focusWin(w))
  })

  // ── tiling: each new window splits what is left. n = how many have opened
  const area = $(".tiles")
  const G = 12
  let shown = T.desk() ? 0 : 3
  const rects = new Map()
  T.tile = (n = shown) => {
    shown = n
    const list = ["files", "kitty", "code"].map((id) => $(`[data-win="${id}"]`))
    $(".tiles-empty").hidden = T.minimized.size < 3
    if (!T.desk()) return list.forEach((w) => (w.hidden = T.minimized.has(w.dataset.win)))
    const W = area.offsetWidth || 884, H = area.offsetHeight || 480
    const open = list.filter((w, i) => i < n && !T.minimized.has(w.dataset.win))
    // a floating window leaves the tiling: the others take its space
    const live = open.filter((w) => !w.floating)
    const half = (W - G) / 2, vh = (H - G) / 2
    const slots = live.length === 1 ? [[0, 0, W, H]] : live.length === 2 ? [[0, 0, half, H], [half + G, 0, half, H]] : [[0, 0, half, H], [half + G, 0, half, vh], [half + G, vh + G, half, vh]]
    const moves = !T.still() && state.ws === 1
    list.forEach((w) => {
      const i = live.indexOf(w), floats = open.includes(w) && !!w.floating
      const was = rects.get(w)
      w.classList.toggle("floating", floats)
      if (i < 0 && !floats) {
        w.hidden = true
        return rects.delete(w)
      }
      w.hidden = false
      const at = (floats ? [w.floating.x, w.floating.y, Math.max(420, W * 0.6), Math.max(230, H * 0.6)] : slots[i]).map(Math.round)
      const [x, y, cw, ch] = at
      const frame = (r) => ({ left: r[0] + "px", top: r[1] + "px", width: r[2] + "px", height: r[3] + "px" })
      Object.assign(w.style, frame(at))
      // the contents take their new size at once and only the frame moves, so text is never stretched
      Object.assign($(".win-body", w).style, { width: cw + "px", height: ch + "px" })
      w.toggleAttribute("data-narrow", cw < 600)
      rects.set(w, at)
      if (!moves || w.pouring) return
      // a new window slides up from the bottom edge
      if (!was) (n > 1 || floats) && w.animate([{ transform: `translateY(${innerHeight - w.getBoundingClientRect().top}px)` }, { transform: "none" }], { duration: 320, easing: T.CSS.in })
      else if (was.join() !== at.join()) w.animate([frame(was), frame(at)], { duration: 320, easing: T.CSS.in })
    })
    // the newest window takes focus, as it does on the desktop
    const last = open.find((w) => w.floating && w === focused) || live.at(-1)
    if (state.ws === 1 && last) T.focusWin(last)
  }

  // ── arriving: the first time, the windows of workspace 2 open one after another
  let opening = []
  T.allOpen = () => {
    opening.forEach(clearTimeout)
    opening = []
    if (shown < 3) T.tile(3)
  }
  T.leave = () => {
    if (opening.length) T.allOpen()
    T.stopTyping?.()
  }
  T.arrive = (i) => {
    if (i !== 1 && opening.length) T.allOpen()
    if (i !== 2) T.stopTyping?.()
    if (i === 1) {
      T.warmGenie?.()
      if (shown || !T.desk()) return
      T.tile(1)
      const gap = T.minimized.size ? 0 : 1
      opening = [setTimeout(T.tile, 520 * gap, 2), setTimeout(() => ((opening = []), T.tile(3)), 980 * gap)]
      return
    }
    if (i === 2) T.demoTyping?.()
    T.focusWin($(".ws:nth-child(" + (i + 1) + ") [data-win]"))
  }

  // ── floating: Super+V on the desktop, and drag to move
  T.float = (w) => {
    if (!T.desk()) return
    w = w || $$(".tiles .window").filter((x) => !x.hidden).at(-1)
    if (!T.tileable(w)) return T.toast("Nothing to float", "Try it on the windows of workspace 2.")
    if (state.ws !== 1) return T.go(1)
    T.allOpen()
    w.floating = w.floating ? null : { x: area.offsetWidth * 0.18, y: area.offsetHeight * 0.2 }
    focused = w
    T.tile()
    T.focusWin(w)
  }
  area.addEventListener("pointerdown", (e) => {
    const w = e.target.closest(".window.floating")
    if (!w || e.button || e.target.closest("input, li, form, button")) return
    e.preventDefault()
    const k = area.getBoundingClientRect().width / area.offsetWidth
    const sx = e.clientX, sy = e.clientY, from = { ...w.floating }
    w.setPointerCapture(e.pointerId)
    getSelection().removeAllRanges()
    // moved by transform while held, then set down in place
    let dx = 0, dy = 0
    const move = (ev) => {
      dx = Math.max(-from.x, Math.min(area.offsetWidth - w.offsetWidth - from.x, (ev.clientX - sx) / k))
      dy = Math.max(-from.y, Math.min(area.offsetHeight - w.offsetHeight - from.y, (ev.clientY - sy) / k))
      w.style.transform = `translate(${dx}px, ${dy}px)`
    }
    const up = () => {
      w.removeEventListener("pointermove", move)
      w.style.transform = ""
      w.floating = { x: from.x + dx, y: from.y + dy }
      // set down where it is: nothing left to animate
      const was = rects.get(w)
      rects.set(w, [Math.round(w.floating.x), Math.round(w.floating.y), was[2], was[3]])
      T.tile()
      T.focusWin(w)
    }
    w.addEventListener("pointermove", move)
    w.addEventListener("pointerup", up, { once: true })
  })

  // ── files
  const files = $$(".files li")
  const pick = (li) => {
    files.forEach((f) => f.setAttribute("aria-selected", f === li))
    const p = $(".preview")
    p.dataset.img = li.dataset.img || ""
    p.classList.toggle("text", !li.dataset.img)
    p.textContent = li.dataset.text || ""
    $(".sel-name").textContent = li.firstChild.textContent
  }
  files.forEach((li) => (li.onclick = () => pick(li)))
  $('[data-win="files"]').addEventListener("keydown", (e) => {
    const d = { ArrowDown: 1, ArrowUp: -1, j: 1, k: -1 }[e.key]
    if (!d || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    const i = files.findIndex((f) => f.getAttribute("aria-selected") === "true")
    pick(files[(i + d + files.length) % files.length])
  })

  // ── terminal
  const log = $(".shell-log")
  $(".prompt").onsubmit = (e) => {
    e.preventDefault()
    const input = $("#sh"), v = input.value.trim()
    input.value = ""
    if (!v) return
    const out = {
      help: "ls · tacet · repo · clear",
      ls: "amber-print.jpg  packing-list.txt  slate-print.jpg  wave-print.jpg",
      tacet: "(the instrument stays silent)",
      repo: T.REPO,
      clear: "",
    }
    if (v === "clear") return (log.textContent = "")
    log.textContent = `~ ❯ ${v}\n${out[v] ?? "This terminal is a drawing of one. Try help."}`
  }

  // ── desktop widgets
  const ticks = $(".w-clock .ticks")
  ticks.innerHTML = Array.from({ length: 12 }, (_, i) => {
    const a = ((i + 1) * Math.PI) / 6
    return `<text x="${50 + Math.sin(a) * 40}" y="${50 - Math.cos(a) * 40}">${i + 1}</text>`
  }).join("")
  const hands = () => {
    const d = new Date(), s = d.getSeconds(), m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60
    for (const [c, a] of [["h", h * 30], ["m", m * 6], ["s", s * 6]]) $(".w-clock ." + c).setAttribute("transform", `rotate(${a} 50 50)`)
  }
  hands()
  T.ticks.push(hands)
  const now = new Date()
  // days to the next 20 March
  const spring = new Date(now.getFullYear(), 2, 20), today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (spring < today) spring.setFullYear(spring.getFullYear() + 1)
  const days = Math.round((spring - today) / 864e5)
  $(".w-count .num").textContent = days
  $(".w-count .ring").style.setProperty("--v", Math.max(3, 100 - (days / 365) * 100))
  $(".w-cal").innerHTML = `<div class="cal-head"><span>${now.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</span></div><div class="grid7">${T.month(now)}</div>`

  // ── Settings: wired to this page
  const box = $(".w-settings")
  const PAGES = [
    { id: "display", name: "Display", icon: "light_mode", words: "brightness night light warm", rows: [{ t: "Brightness", range: "bright", min: 40, max: 100, unit: "%" }, { t: "Night Light", note: "Warmer colours after dark", sw: "night" }] },
    { id: "notify", name: "Notifications", icon: "notifications", words: "do not disturb toast test", rows: [{ t: "Do Not Disturb", note: "Notices wait by the calendar", sw: "dnd" }, { t: "Toasts drop from the clock", button: "Send a test", run: () => (state.dnd ? T.toast("Do Not Disturb is on", "The test is waiting by the calendar.") : null, T.notify("A quiet notice", "It leaves by itself.", "system", "Tacet")) }] },
    { id: "dock", name: "Dock", icon: "widgets", words: "position icon size magnification amount", rows: [{ t: "Position", seg: "dockPos", opts: [["left", "Left"], ["bottom", "Bottom"], ["right", "Right"]] }, { t: "Icon size", range: "dockSize", min: 36, max: 60, unit: "" }, { t: "Magnification", sw: "magnify" }, { t: "Amount", range: "amount", min: 110, max: 190, unit: "%" }] },
    { id: "about", name: "About", icon: "computer", words: "tacet version repository", about: true },
  ]
  // a phone has no dock to move or magnify
  if (T.narrow()) PAGES.splice(2, 1)
  let page = T.narrow() ? "display" : "dock"
  box.textContent = ""
  const side = el("div", "side")
  side.innerHTML = `<input type="search" aria-label="Search settings" placeholder="Search" autocomplete="off">`
  const tabs = el("div")
  tabs.style.display = "contents"
  side.append(tabs)
  const body = el("div", "page")
  box.append(side, body)
  const drawTabs = () => {
    const q = $("input", side).value.trim().toLowerCase()
    const list = PAGES.filter((p) => !q || `${p.name} ${p.words}`.toLowerCase().includes(q))
    if (list.length && !list.some((p) => p.id === page)) (page = list[0].id), drawPage()
    tabs.textContent = ""
    if (!list.length) tabs.append(el("p", "none", "No settings match."))
    for (const p of list) {
      const b = el("button", "", `${icon(p.icon)}${p.name}`)
      b.type = "button"
      b.setAttribute("aria-selected", p.id === page)
      b.onclick = () => {
        page = p.id
        drawTabs()
        drawPage()
        tabs.querySelector('[aria-selected="true"]').focus({ preventScroll: true })
      }
      tabs.append(b)
    }
  }
  function drawPage() {
    const p = PAGES.find((x) => x.id === page)
    body.innerHTML = `<h3>${p.name}</h3>`
    if (p.about) {
      body.insertAdjacentHTML("beforeend", `<p>Tacet. A Hyprland desktop with a shell written from scratch in AGS v3 and GTK4, by one person.</p><p>Built on Hyprland 0.57, GTK 4.24 and AGS 3.1, on an Arch Linux laptop.</p><a class="btn solid" href="${T.REPO}">View on GitHub</a>`)
      return
    }
    for (const r of p.rows) {
      const row = el("div", "set", `<span>${r.t}${r.note ? `<small>${r.note}</small>` : ""}</span><span class="ctl"></span>`)
      const ctl = $(".ctl", row)
      if (r.sw) {
        const b = el("button", "sw" + (state[r.sw] ? " on" : ""))
        b.type = "button"
        b.setAttribute("role", "switch")
        b.setAttribute("aria-checked", state[r.sw])
        b.setAttribute("aria-label", r.t)
        b.dataset.k = r.sw
        b.onclick = () => set({ [r.sw]: !state[r.sw] })
        ctl.append(b)
      } else if (r.range) {
        ctl.innerHTML = `<input type="range" min="${r.min}" max="${r.max}" aria-label="${r.t}" data-k="${r.range}" data-unit="${r.unit}"><output></output>`
        $("input", ctl).oninput = (e) => set({ [r.range]: +e.target.value })
      } else if (r.seg) {
        const g = el("div", "seg")
        g.setAttribute("role", "group")
        g.setAttribute("aria-label", r.t)
        for (const [v, n] of r.opts) {
          const b = el("button", "", n)
          b.type = "button"
          b.dataset.k = r.seg
          b.dataset.v = v
          b.onclick = () => set({ [r.seg]: v })
          g.append(b)
        }
        ctl.append(g)
      } else {
        const b = el("button", "btn", r.button)
        b.type = "button"
        b.onclick = r.run
        ctl.append(b)
      }
      body.append(row)
    }
    sync()
  }
  // values change in place, so a slider keeps its drag and a button its focus
  function sync() {
    $$("[data-k]", body).forEach((n) => {
      const v = state[n.dataset.k]
      if (n.type === "range") {
        n.value = v
        n.style.setProperty("--v", ((v - n.min) / (n.max - n.min)) * 100 + "%")
        n.nextElementSibling.textContent = v + n.dataset.unit
      } else if (n.dataset.v) n.setAttribute("aria-pressed", v === n.dataset.v)
      else {
        n.classList.toggle("on", v)
        n.setAttribute("aria-checked", v)
      }
    })
  }
  $("input", side).oninput = drawTabs
  drawTabs()
  drawPage()
  T.on(sync)

  // ── pictures
  const SHOTS = [
    ["datemenu", "Notifications", "Notifications and calendar: Super + N", "Notifications beside a calendar, under the bar's clock", 1800, 1125],
    ["widgets", "Widget gallery", "Desktop widget gallery: Super + G", "A gallery of desktop widgets", 2400, 1500],
    ["shotmenu", "Capture", "Screenshots and recording: Print", "A capture region with the capture toolbar", 1920, 1200],
    ["themes", "Light and dark", "Light and dark, themed from the wallpaper: Super + W", "The desktop split between dark and light themes", 2400, 1500],
  ]
  const viewer = $(".viewer"), thumbs = $(".thumbs")
  let shot = SHOTS[0]
  // as large as the window allows, never past the picture's own pixels
  T.fitShot = () => {
    if (!T.desk()) return (viewer.style.width = "")
    const room = $("#pictures .fit")
    const h = room.offsetHeight - 42, w = room.offsetWidth - $(".note", room).offsetWidth - 16
    viewer.style.width = Math.floor(Math.min(w, h * 1.6, shot[4] / devicePixelRatio)) + "px"
  }
  T.show = (id) => {
    shot = SHOTS.find((x) => x[0] === id)
    const [, , caption, alt, w, h] = shot
    const next = new Image()
    next.src = `assets/shots/${id}.webp`
    const swap = () => {
      if (shot[0] !== id) return
      Object.assign($("img", viewer), { src: next.src, alt: `Screenshot: ${alt}`, width: w, height: h })
      $("figcaption", viewer).textContent = caption
      T.fitShot()
    }
    next.decode().then(swap, swap)
    $$("button", thumbs).forEach((b) => b.setAttribute("aria-pressed", b.dataset.id === id))
  }
  for (const [id, name] of SHOTS) {
    const b = el("button", "", name)
    b.type = "button"
    b.dataset.id = id
    b.onclick = () => T.show(id)
    thumbs.append(b)
  }
  T.show("datemenu")

  // pictures and links are not things to drag around here
  addEventListener("dragstart", (e) => e.preventDefault())

  // ── page buttons
  $$("[data-do]").forEach((b) => (b.onclick = () => {
    const what = b.dataset.do
    if (what === "launcher") T.launcher()
    if (what === "keys") T.keys()
    if (what === "float") T.float(T.focused())
    if (what === "min") {
      const w = T.focused() || $$(".tiles .window").filter((x) => !x.hidden).at(-1)
      w ? T.minimize(w) : T.toast("Nothing to minimize", "Every window is in the dock already.")
    }
    if (what === "copy") {
      const done = () => ((b.textContent = "Copied"), setTimeout(() => (b.textContent = "Copy"), 1600))
      const select = () => (getSelection().selectAllChildren($(".clone code")), (b.textContent = "Selected"))
      navigator.clipboard ? navigator.clipboard.writeText($(".clone code").textContent).then(done, select) : select()
    }
  }))
})()
