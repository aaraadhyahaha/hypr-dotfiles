// The menu bar, its menus and panels, and the page's keys. Nothing here animates: that is the shell's rule.
;(() => {
  const { $, $$, el, icon, state, set } = T
  const bar = $("#bar")
  const host = $("#menus")
  const MARK = `<svg viewBox="0 0 100 70" aria-hidden="true"><path d="M6.25 0H93.75V12.5H75V37.5H25V12.5H6.25ZM6.25 50H93.75V62.5H6.25Z"/></svg>`
  const CC = `<svg width="16" height="16" viewBox="0 0 17 17" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M5 1.5h7a3.25 3.25 0 0 1 0 6.5H5a3.25 3.25 0 0 1 0-6.5Zm7 1.2a2.05 2.05 0 1 0 0 4.1 2.05 2.05 0 0 0 0-4.1ZM5 9h7a3.25 3.25 0 0 1 0 6.5H5A3.25 3.25 0 0 1 5 9Zm0 1.2a2.05 2.05 0 1 0 0 4.1 2.05 2.05 0 0 0 0-4.1Z"/></svg>`

  // ── what is in each menu. {t:text, i:icon, k:shortcut, run, off, on, sw:stateKey, sub:[…]}; null is a hairline
  const go = (i) => () => T.go(i)
  const LOGO = () => [
    { t: "About Tacet", i: "computer", run: go(0) }, null,
    { t: "Settings…", i: "settings", k: "⌘ ,", run: go(3) },
    { t: "Open Launcher", i: "apps", k: "⌘ Space", run: () => T.launcher() },
    { t: "Change Wallpaper…", i: "wallpaper", k: "⌘ W", off: true },
    { t: "Keyboard Shortcuts…", i: "keyboard", k: "?", run: () => T.keys() }, null,
    { t: "Sleep", i: "bedtime", run: () => T.lock() },
    { t: "Restart…", i: "restart_alt", run: () => T.restart() },
    { t: "Shut Down…", i: "power_settings_new", run: () => T.shutdown() }, null,
    { t: "Lock Screen", i: "lock", k: "⌘ L", run: () => T.lock() },
    { t: "Open Repository", i: "desktop_windows", href: T.REPO },
  ]
  const WINDOW = () => {
    const w = T.focused()
    const none = !T.tileable(w)
    return [
      { t: "Minimize", i: "remove", k: "⌘ H", off: none, run: () => T.minimize(w) },
      { t: "Toggle Floating", i: "select_window", k: "⌘ V", off: none || !T.desk(), run: () => T.float(w) },
      { t: "Restore All", i: "grid_view", off: !T.minimized.size, run: () => [...T.minimized.keys()].forEach(T.restore) }, null,
      { t: "Switch Workspace", i: "desktop_windows", sub: ["Desktop", "Windows", "Launcher", "Settings", "Pictures"].map((n, i) => ({ t: n, k: "⌘ " + (i + 1), on: state.ws === i, run: go(i) })) }, null,
      { t: "Close Window", i: "close", k: "⌘ C", off: none, run: () => T.minimize(w, true) },
    ]
  }
  const NET = () => [
    { head: "Wi-Fi", sw: "wifi" }, null, { lab: "Known Networks" },
    { t: "Aurora", i: "wifi", on: state.wifi, off: !state.wifi }, { t: "Lighthouse", i: "wifi_2_bar", off: !state.wifi }, null,
    { t: "Other Networks", i: "", off: !state.wifi, sub: [{ t: "Reading Room", i: "wifi_1_bar" }, { t: "Platform 3", i: "wifi_1_bar" }] },
  ]
  const BT = () => [
    { head: "Bluetooth", sw: "bt" }, null, { lab: "Devices" },
    { t: "Studio Headphones", i: "headphones", on: state.bt, off: !state.bt }, { t: "Desk Mouse", i: "mouse", off: !state.bt }, { t: "Travel Keyboard", i: "keyboard", off: !state.bt },
  ]
  const OUT = () => ["Speakers", "Studio Headphones"].map((n) => ({ t: n, i: n === "Speakers" ? "speaker" : "headphones", on: state.output === n, run: () => set({ output: n }), keep: true }))
  const SOUND = () => [{ head: "Sound" }, { slider: "vol", i: "volume_up", label: "Volume" }, null, { lab: "Output" }, ...OUT()]
  const BATTERY = () => [
    { head: "Battery", note: "78%" }, { say: "On battery. 4 hr 10 min left." }, null, { lab: "Power Mode" },
    ...["Saver", "Balanced", "Performance"].map((n, i) => ({ t: n, i: ["eco", "balance", "bolt"][i], on: state.power === n, run: () => set({ power: n }), keep: true })),
  ]
  const CCM = () => [
    { slider: "bright", i: "light_mode", label: "Brightness", min: 40, pc: true },
    { slider: "vol", i: "volume_up", label: "Volume", pc: true },
    { t: "Output", i: "speaker", val: state.output, sub: OUT() }, null,
    { t: "Wi-Fi", i: "wifi", val: state.wifi ? "Aurora" : "Off", sub: NET() },
    { t: "Bluetooth", i: "bluetooth", val: state.bt ? "Studio Headphones" : "Off", sub: BT() }, null,
    { t: "Do Not Disturb", i: "nightlight", sw: "dnd" },
    { t: "Keep Awake", i: "coffee", sw: "awake" },
    { t: "Night Light", i: "wb_twilight", sw: "night" },
    { t: "Mute Microphone", i: "mic_off", sw: "mic" }, null,
    { media: true }, null,
    { t: "Capture Screen…", i: "screenshot_region", k: "Print", run: () => (T.show("shotmenu"), T.go(4)) },
    { t: "Settings…", i: "settings", k: "⌘ ,", run: go(3) },
    { t: "Power", i: "power_settings_new", sub: [{ t: "Lock Screen", i: "lock", run: () => T.lock() }, { t: "Restart…", i: "restart_alt", run: () => T.restart() }, { t: "Shut Down…", i: "power_settings_new", run: () => T.shutdown() }] },
  ]
  let calAt = new Date()
  const CLOCK = () => [
    { head: "Notifications", note: T.notices.length ? `${T.notices.length} waiting` : "" },
    ...T.notices.slice(0, 3).map((n) => ({ notice: n })),
    ...(T.notices.length ? [{ t: "Clear All", i: "close", keep: true, run: () => (T.notices.length = 0) }] : [{ say: "Nothing new." }]),
    null, { cal: true },
  ]
  const FOCUS = () => [{ head: "Focus" }, { focus: true }, null, { t: "Reset", i: "replay", keep: true, run: () => set({ focusOn: false, focusLeft: state.focusLen }) }, { t: "Five-minute break", i: "coffee", keep: true, run: () => set({ focusLen: 300, focusLeft: 300, focusOn: true }) }]
  const MEDIA = () => [{ media: true }, { seek: true }]

  // ── the bar
  const titles = []
  const menubar = el("div", "menubar")
  menubar.setAttribute("role", "toolbar")
  menubar.setAttribute("aria-label", "Menu bar")
  const add = (id, cls, html, rows, label, opts = {}) => {
    const b = el("button", "t " + cls, html)
    b.type = "button"
    b.dataset.menu = id
    b.setAttribute("aria-haspopup", "menu")
    b.setAttribute("aria-expanded", "false")
    if (label) b.setAttribute("aria-label", label)
    menubar.append(b)
    const item = { id, b, rows, ...opts }
    titles.push(item)
    return item
  }
  const logo = add("logo", "logo", MARK, LOGO, "Tacet menu")
  const app = add("app", "app wide", "Tacet", () => [{ t: `About ${state.app}`, i: "computer", run: () => T.toast(state.app, "Part of this page's demo.") }, null, { t: "Hide", i: "visibility", run: () => T.minimize(T.focused()), off: !T.tileable(T.focused()) }], "App menu")
  add("window", "wide", "Window", WINDOW)
  menubar.append(el("span", "gap"))
  const repo = el("a", "t st wide", "GitHub&nbsp;↗")
  repo.href = T.REPO
  const pips = el("div", "pips")
  for (let i = 0; i < 5; i++) {
    const p = el("button", "pip")
    p.type = "button"
    p.setAttribute("aria-label", `Workspace ${i + 1}`)
    p.onclick = () => T.go(i)
    pips.append(p)
  }
  menubar.append(repo, pips)
  const focusT = add("focus", "st wide num", "", FOCUS, "Focus timer", { right: true, panel: true })
  const mediaT = add("media", "st wide", icon("music_note"), MEDIA, "Media player", { right: true, panel: true })
  const soundT = add("sound", "st wide", "", SOUND, "Sound", { right: true, wide: true })
  const btT = add("bt", "st wide", "", BT, "Bluetooth", { right: true, wide: true })
  const wifiT = add("wifi", "st wide", "", NET, "Wi-Fi", { right: true, wide: true })
  const batT = add("battery", "st", icon("battery_5_bar") + `<span class="num">78%</span>`, BATTERY, "Battery, 78 percent", { right: true, wide: true })
  add("cc", "st", CC, CCM, "Control Center", { right: true, wide: true })
  const clockT = add("clock", "st last num", "", CLOCK, "Notifications and calendar", { right: true, panel: true })
  bar.textContent = ""
  bar.append(menubar)
  const phoneRepo = el("a", "t st coarse", "GitHub&nbsp;↗")
  phoneRepo.href = T.REPO
  if (matchMedia("(max-width: 640px)").matches) menubar.insertBefore(phoneRepo, batT.b)

  const clockText = () => {
    const d = new Date()
    const day = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).replace(",", "")
    const html = `<span class="bar-day">${day}&ensp;</span><span class="bar-time">${d.toTimeString().slice(0, 5)}</span>`
    if (clockT.b.innerHTML !== html) clockT.b.innerHTML = html
  }
  function paint() {
    clockText()
    const t = state.focusOn || state.focusLeft !== state.focusLen ? T.mmss(state.focusLeft) : ""
    focusT.b.innerHTML = icon("timer") + (t ? `<span>${t}</span>` : "")
    soundT.b.innerHTML = icon(state.vol === 0 ? "volume_off" : state.vol < 50 ? "volume_down" : "volume_up")
    btT.b.innerHTML = icon(state.bt ? "bluetooth" : "bluetooth_disabled")
    wifiT.b.innerHTML = icon(state.wifi ? "wifi" : "wifi_off")
    app.b.textContent = state.app
    $$(".pip", pips).forEach((p, i) => (i === state.ws ? p.setAttribute("aria-current", "true") : p.removeAttribute("aria-current")))
    $("#tint .night").style.opacity = state.night ? 0.22 : 0
    $("#tint .dim").style.opacity = ((100 - state.bright) / 100) * 0.7
  }
  T.on((keys) => {
    if (keys.some((k) => k !== "seek")) paint()
    if (open && !sliding && !keys.every((k) => k === "vol" || k === "bright")) refresh()
  })
  T.ticks.push(clockText)
  paint()

  // ── menus. open = {title, menu, sub}
  let open = null
  let sliding = false
  const focusables = (m) => $$('[role^="menuitem"]:not([aria-disabled="true"]), input, .play, .mb, .cal button', m)

  function row(d, menu) {
    if (d === null) return menu.append(el("div", "hr"))
    if (d.lab) return menu.append(el("div", "lab", d.lab))
    if (d.say) return menu.append(el("p", "mnote", d.say))
    if (d.head !== undefined) {
      if (!d.sw) return menu.append(el("div", "mhead", `<span>${d.head}</span>${d.note ? `<small>${d.note}</small>` : ""}`))
      d = { t: `<b>${d.head}</b>`, sw: d.sw }
    }
    if (d.slider) {
      const s = el("div", "sl", `${icon(d.i)}<input type="range" min="${d.min || 0}" max="100" value="${state[d.slider]}" aria-label="${d.label}">${d.pc ? `<span class="pc num">${state[d.slider]}%</span>` : ""}`)
      const input = $("input", s)
      const draw = () => {
        const min = d.min || 0
        input.style.setProperty("--v", ((input.value - min) / (100 - min)) * 100 + "%")
        if (d.pc) $(".pc", s).textContent = input.value + "%"
      }
      draw()
      input.oninput = () => {
        sliding = true
        set({ [d.slider]: +input.value })
        draw()
        sliding = false
      }
      return menu.append(s)
    }
    if (d.media) {
      const [name, who] = T.TRACKS[state.track]
      const n = el("div", "np", `<span class="art"></span><span class="who"><b>${name}</b><small>${who}</small></span>`)
      for (const [ic, label, fn] of [
        ["skip_previous", "Previous", () => set({ track: (state.track + 2) % 3, seek: 0 })],
        [state.playing ? "pause" : "play_arrow", state.playing ? "Pause" : "Play", () => set({ playing: !state.playing })],
        ["skip_next", "Next", () => set({ track: (state.track + 1) % 3, seek: 0 })],
      ]) {
        const b = el("button", "mb", icon(ic))
        b.type = "button"
        b.setAttribute("aria-label", label)
        b.onclick = fn
        n.append(b)
      }
      return menu.append(n)
    }
    if (d.seek) {
      const len = T.TRACKS[state.track][2]
      const s = el("div", "sl", `<span class="pc num">${T.mmss(state.seek)}</span><input type="range" min="0" max="${len}" value="${state.seek}" aria-label="Seek" style="--v:${(state.seek / len) * 100}%"><span class="pc num">${T.mmss(len)}</span>`)
      $("input", s).onchange = (e) => set({ seek: +e.target.value })
      return menu.append(s)
    }
    if (d.focus) {
      const n = el("div", "focus", `<div><span class="big">${T.mmss(state.focusLeft)}</span><small>${state.focusOn ? "Running" : "Ready when you are"}</small></div>`)
      const b = el("button", "play", icon(state.focusOn ? "pause" : "play_arrow"))
      b.type = "button"
      b.setAttribute("aria-label", state.focusOn ? "Pause timer" : "Start timer")
      b.style.setProperty("--v", 100 - (state.focusLeft / state.focusLen) * 100)
      b.onclick = () => set({ focusOn: !state.focusOn })
      n.append(b)
      return menu.append(n)
    }
    if (d.notice) {
      const n = d.notice
      return menu.append(el("div", "notif", `${T.img(n.icon)}<div><b>${T.esc(n.title)}</b><span>${T.esc(n.body)}</span></div>`))
    }
    if (d.cal) {
      const c = el("div", "cal")
      const draw = () => {
        c.innerHTML = `<div class="cal-head"><span>${calAt.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</span><span><button type="button" aria-label="Previous month">${icon("chevron_left")}</button><button type="button" aria-label="Next month">${icon("chevron_right")}</button></span></div><div class="grid7">${T.month(calAt)}</div>`
        $$("button", c).forEach((b, i) => (b.onclick = () => {
          calAt = new Date(calAt.getFullYear(), calAt.getMonth() + (i ? 1 : -1), 1)
          draw()
          $$("button", c)[i].focus()
        }))
      }
      draw()
      return menu.append(c)
    }
    const n = el(d.href ? "a" : "button", "r")
    if (d.href) n.href = d.href
    else n.type = "button"
    n.tabIndex = -1
    const checkable = d.on !== undefined
    n.setAttribute("role", d.sw ? "menuitemcheckbox" : checkable ? "menuitemradio" : "menuitem")
    if (d.sw) n.setAttribute("aria-checked", state[d.sw])
    if (checkable) n.setAttribute("aria-checked", d.on)
    if (d.off) n.setAttribute("aria-disabled", "true")
    if (d.sub) n.setAttribute("aria-haspopup", "menu")
    n.innerHTML =
      (d.i !== undefined || checkable ? `<span class="ic" aria-hidden="true">${d.i ? icon(d.i) : d.on ? icon("check") : ""}</span>` : "") +
      `<span class="tx">${d.t}</span>` +
      (d.k ? `<span class="k" aria-hidden="true">${d.k}</span>` : "") +
      (d.val ? `<span class="k v">${d.val}</span>` : "") +
      (d.sw ? `<span class="sw" aria-hidden="true"></span>` : "") +
      (d.i && d.on ? `<span class="k" style="color:inherit" aria-hidden="true">${icon("check")}</span>` : "") +
      (d.sub ? `<span class="go i" aria-hidden="true">chevron_right</span>` : "")
    n.item = d
    n.onclick = (e) => {
      if (d.off) return
      if (d.sub) return openSub(n, true)
      if (d.sw) return set({ [d.sw]: !state[d.sw] })
      if (d.keep) {
        d.run()
        return refresh()
      }
      if (d.run || d.href) {
        close(!d.run)
        d.run?.()
      }
    }
    menu.append(n)
  }

  function build(rows, cls = "") {
    const m = el("div", "m " + cls)
    m.setAttribute("role", "menu")
    rows.forEach((r) => row(r, m))
    return m
  }
  function place(title) {
    const m = build(title.rows(), title.panel ? "panel" : title.wide ? "wide" : "")
    m.setAttribute("aria-label", title.b.getAttribute("aria-label") || title.b.textContent)
    host.append(m)
    if (T.narrow()) {
      m.classList.add("sheet")
      const c = el("button", "r sheet-close", "Done")
      c.type = "button"
      c.onclick = () => close()
      m.append(c)
    } else {
      const b = title.b.getBoundingClientRect()
      const w = m.offsetWidth
      m.style.top = b.bottom + "px"
      m.style.left = Math.round(Math.max(4, Math.min(title.right ? b.right - w : b.left, innerWidth - w - 4))) + "px"
    }
    return m
  }
  function show(title, focus) {
    if (open?.title === title) return
    close(false)
    T.closeStack?.()
    if (title.id === "clock") calAt = new Date()
    title.b.setAttribute("aria-expanded", "true")
    open = { title, menu: place(title), sub: null, at: scrollY }
    if (focus) focusables(open.menu)[0]?.focus({ preventScroll: true })
  }
  function close(refocus = true) {
    if (!open) return
    const { title, menu } = open
    const had = host.contains(document.activeElement)
    title.b.setAttribute("aria-expanded", "false")
    host.textContent = ""
    open = null
    if (refocus && had) title.b.focus({ preventScroll: true })
  }
  // a state changed under an open menu: redraw it in place, keeping the row the visitor is on
  function refresh() {
    if (!open) return
    const inSub = open.sub && open.sub.contains(document.activeElement)
    const idx = focusables(inSub ? open.sub : open.menu).indexOf(document.activeElement)
    const subAt = open.sub ? $$('[aria-haspopup="menu"]', open.menu).indexOf(open.parent) : -1
    const scroll = open.menu.scrollTop
    host.textContent = ""
    open.menu = place(open.title)
    open.menu.scrollTop = scroll
    open.sub = null
    if (subAt >= 0) openSub($$('[aria-haspopup="menu"]', open.menu)[subAt])
    if (idx >= 0) focusables(inSub && open.sub ? open.sub : open.menu)[idx]?.focus({ preventScroll: true })
  }
  function openSub(n, focus) {
    if (!open || n.getAttribute("aria-disabled") === "true") return
    if (open.parent !== n || !open.sub) {
      open.sub?.remove()
      open.parent?.classList.remove("sel")
      const s = (open.sub = build(n.item.sub, "wide"))
      open.parent = n
      n.classList.add("sel")
      s.setAttribute("aria-label", n.item.t)
      host.append(s)
      if (T.narrow()) s.classList.add("sheet")
      else {
        const b = n.getBoundingClientRect(), mb = open.menu.getBoundingClientRect(), w = s.offsetWidth
        s.style.left = (mb.right - 3 + w > innerWidth - 4 ? mb.left - w + 3 : mb.right - 3) + "px"
        s.style.top = Math.max(30, Math.min(b.top - 5, innerHeight - s.offsetHeight - 6)) + "px"
      }
    }
    if (focus) focusables(open.sub)[0]?.focus({ preventScroll: true })
  }
  const closeSub = () => {
    if (!open?.sub) return
    open.sub.remove()
    open.parent.classList.remove("sel")
    open.sub = open.parent = null
  }

  menubar.addEventListener("click", (e) => {
    const t = titles.find((x) => x.b.contains(e.target))
    if (!t) return
    if (open?.title === t) close()
    else show(t, e.detail === 0)
  })
  menubar.addEventListener("pointerover", (e) => {
    if (!open || e.pointerType !== "mouse") return
    const t = titles.find((x) => x.b.contains(e.target))
    if (t) show(t)
  })
  let stall
  host.addEventListener("pointerover", (e) => {
    const r = e.target.closest(".r")
    if (!r || !open || e.pointerType !== "mouse") return
    clearTimeout(stall)
    if (!open.sub?.contains(r)) {
      // a short grace, so the pointer can cut across to an open submenu
      stall = setTimeout(() => (r.item?.sub ? openSub(r) : closeSub()), open.sub && r !== open.parent ? 180 : 0)
    }
    if (r.getAttribute("aria-disabled") !== "true") r.focus({ preventScroll: true })
  })
  addEventListener("pointerdown", (e) => {
    if (open && !host.contains(e.target) && !menubar.contains(e.target)) close(false)
  })
  addEventListener("scroll", () => open && !T.narrow() && Math.abs(scrollY - open.at) > 60 && close(false), { passive: true })
  addEventListener("resize", () => close(false))

  function menuKey(e) {
    const inSub = open.sub?.contains(document.activeElement)
    const m = inSub ? open.sub : open.menu
    const list = focusables(m)
    const i = list.indexOf(document.activeElement)
    const move = (k) => list[(k + list.length) % list.length]?.focus({ preventScroll: true })
    const next = (d) => {
      const vis = titles.filter((t) => t.b.offsetParent)
      const t = vis[(vis.indexOf(open.title) + d + vis.length) % vis.length]
      show(t, true)
    }
    const range = document.activeElement?.type === "range"
    const keys = {
      Escape: () => (inSub ? (open.parent.focus(), closeSub()) : (open.title.b.focus({ preventScroll: true }), close(false))),
      ArrowDown: () => move(i + 1),
      ArrowUp: () => move(i < 0 ? -1 : i - 1),
      Home: () => move(0),
      End: () => move(-1),
      ArrowRight: range ? null : () => (document.activeElement?.item?.sub ? openSub(document.activeElement, true) : next(1)),
      ArrowLeft: range ? null : () => (inSub ? (open.parent.focus(), closeSub()) : next(-1)),
      Tab: () => (open.title.b.focus({ preventScroll: true }), close(false)),
    }
    const fn = keys[e.key]
    if (fn) {
      if (e.key !== "Tab") e.preventDefault()
      fn()
      return true
    }
    // type to select
    if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const hit = list.find((n) => n.item && n.item.t.toLowerCase().startsWith(e.key.toLowerCase()))
      hit?.focus({ preventScroll: true })
      return true
    }
    return false
  }

  // ── the page's keys. Never a browser shortcut: no modifiers, and not while typing
  const keysDialog = $("#keys")
  T.keys = () => {
    close(false)
    if (!keysDialog.open) keysDialog.showModal()
  }
  const byId = (id) => titles.find((t) => t.id === id)
  addEventListener("keydown", (e) => {
    if (e.defaultPrevented) return
    if (open && menuKey(e)) return
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === "Escape") {
      T.closeStack?.()
      return
    }
    const typing = e.target.closest?.("input, textarea, [contenteditable]")
    if (typing && typing.type !== "checkbox") return
    if (keysDialog.open || !$("#launcher").hidden || !$("#single").checked) return
    // arrows walk the bar when it has focus
    if (menubar.contains(e.target) && /^Arrow(Left|Right|Down)$/.test(e.key)) {
      e.preventDefault()
      const vis = titles.filter((t) => t.b.offsetParent)
      const i = vis.findIndex((t) => t.b === e.target)
      if (e.key === "ArrowDown") return i >= 0 && show(vis[i], true)
      return vis[(i + (e.key === "ArrowRight" ? 1 : -1) + vis.length) % vis.length].b.focus()
    }
    const map = {
      "/": () => T.launcher(),
      "?": () => T.keys(),
      "[": () => T.go(Math.max(0, state.ws - 1)),
      "]": () => T.go(Math.min(4, state.ws + 1)),
      m: () => (T.reveal(), logo.b.focus({ preventScroll: true })),
      d: () => (T.reveal(), T.focusDock()),
      a: () => (T.reveal(), show(byId("cc"), true)),
      n: () => (T.reveal(), show(byId("clock"), true)),
      ",": () => T.go(3),
      h: () => T.focused() && T.minimize(T.focused()),
      l: () => T.lock(),
      v: () => T.float(T.focused()),
    }
    const fn = map[e.key] || (/^[1-5]$/.test(e.key) ? () => T.go(+e.key - 1) : null)
    if (fn) {
      e.preventDefault()
      fn()
    }
  })

  T.closeMenus = () => close(false)
})()
