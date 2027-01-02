// One session with seven stops: the lock screen, five workspaces, the end.
// Scrolling picks the next stop, as Super + scroll does on the desktop, and the shell plays the move on its
// own clock. Nothing follows the wheel, so a stop never rests halfway, and every move can be turned back.
;(() => {
  const { $, $$, state, set, ramp, mix, EASE } = T
  const root = document.documentElement
  const lock = $("#lock"), rest = $(".lock-rest"), lockRepo = $(".lock-repo"), lockDim = $(".lock-dim"), slot = $(".lock-clock")
  const spaces = $$(".ws"), off = $("#off"), offBody = $(".off-body"), offMark = $(".off-mark")
  const bar = $("#bar"), dock = $("#dock"), flyer = $("#flyer")
  const serif = $("#flyer .serif"), sans = $("#flyer .sans")
  const IDS = ["desktop", "windows", "search", "settings", "pictures"]
  const DESK = "(min-width: 900px) and (min-height: 480px) and (prefers-reduced-motion: no-preference)"
  const GAP = 20
  const LAST = spaces.length - 1

  // ── a value on its own clock. Starting it again picks up from wherever it is
  const running = new Set()
  let frameAsked = 0
  const clock = (v) => ({
    v,
    run(to, ms, ease = (x) => x) {
      if (to === this.v && !running.has(this)) return
      if (ms <= 0) return this.jump(to)
      Object.assign(this, { from: this.v, to, ms, ease, t0: null })
      running.add(this)
      ask()
    },
    jump(to) {
      this.v = to
      running.delete(this)
      ask()
    },
    step(now) {
      this.t0 ??= now - 8
      const p = Math.min(1, (now - this.t0) / this.ms)
      this.v = p < 1 ? mix(this.from, this.to, this.ease(p)) : this.to
      if (p >= 1) running.delete(this)
    },
  })
  const ask = () => (frameAsked ||= requestAnimationFrame(tick))
  function tick(now) {
    frameAsked = 0
    pace(now)
    for (const c of running) c.step(now)
    draw()
    if (running.size) ask()
  }

  const unlock = clock(0) // 0 the lock screen, 1 the desktop; its curve is applied in draw()
  const pos = clock(0) // where the view is along the row of workspaces
  const shut = clock(0) // 0 open, 1 the end, in parts of CLOSE
  const UNLOCK = 640, LOCK = 480, SLIDE = 320
  // the closing: 160 the wallpaper covers the desktop while the screen closes in 640, 160 white, 200 rest, 320 the words
  const CLOSE = 1320, REOPEN = 860

  // ── blur behind what slides is measured, not assumed: a computer that can't keep up gets solid cards
  let lastFrame = 0, gaps = [], slow = 0
  function pace(now) {
    if (running.has(pos)) {
      if (lastFrame) gaps.push(now - lastFrame)
      lastFrame = now
      return
    }
    if (gaps.length > 5) {
      const mid = gaps.sort((a, b) => a - b)[gaps.length >> 1]
      slow = mid > 26 ? slow + 1 : 0
      if (slow >= 2) root.classList.add("flat")
    } else if (gaps.length && gaps.reduce((a, b) => a + b, 0) > 200 && ++slow >= 2) root.classList.add("flat")
    gaps = []
    lastFrame = 0
  }

  // ── where things are
  let vh = innerHeight, vw = innerWidth
  let from = null // the big clock and the bar's clock
  let mark = { size: 92, y: 60 }
  const snap = (x) => Math.round(x * devicePixelRatio) / devicePixelRatio
  function measure() {
    vh = innerHeight
    vw = innerWidth
    from = null
    if (!T.desk()) return
    // the layout fits the window; it only scales down when the window is too short to lay out
    const side = state.dockPos !== "bottom", dockRoom = state.dockSize + 30
    const wide = vw - 32 - (side ? dockRoom * 2 : 0), room = vh - 28 - (side ? 24 : dockRoom) - 12
    const k = Math.min(1, room / 440)
    const w = Math.min(wide / k, 1240), h = Math.min(room / k, 800)
    const st = root.style
    st.setProperty("--w", snap(w) + "px")
    st.setProperty("--h", snap(h) + "px")
    st.setProperty("--x", snap((vw - w * k) / 2) + "px")
    st.setProperty("--y", snap(28 + 12 + (room - h * k) / 2) + "px")
    st.setProperty("--k", k === 1 ? "none" : `scale(${k})`)
    mark.size = Math.max(84, Math.min(150, Math.round((vh * 132) / 864)))
    mark.y = Math.max(20, Math.round((vh - mark.size * 0.9 - offBody.offsetHeight) / 2))
    st.setProperty("--mark", mark.size + "px")
    st.setProperty("--mark-y", mark.y + "px")
    T.tile()
    T.fitShot?.()
  }

  // four black panels close onto the mark's block
  const panels = { off: $$(".shutters i", off), boot: $$("#boot .shutters i") }
  const aperture = (p4, p, top) => {
    const m = mark.size / 100, x = vw / 2 - 25 * m, y = top + 31.25 * m, w = 50 * m, h = 25 * m
    p4[0].style.transform = `scaleY(${(p * y) / vh})`
    p4[1].style.transform = `scaleY(${(p * (vh - y - h)) / vh})`
    p4[2].style.transform = `scaleX(${(p * x) / vw})`
    p4[3].style.transform = `scaleX(${(p * (vw - x - w)) / vw})`
  }

  function clockEnds() {
    const time = new Date().toTimeString().slice(0, 5)
    serif.textContent = sans.textContent = slot.textContent = time
    const a = slot.getBoundingClientRect(), b = $(".bar-time")?.getBoundingClientRect()
    if (!b) return
    const size = parseFloat(getComputedStyle(slot).fontSize)
    from = {
      x: a.left + a.width / 2, y: a.top + a.height / 2, w: serif.offsetWidth * (size / 200), h: size,
      tx: b.left + b.width / 2, ty: b.top + b.height / 2, tw: sans.offsetWidth, th: sans.offsetHeight,
      sw: serif.offsetWidth, sh: serif.offsetHeight,
    }
  }
  function fly(u) {
    const moving = u > 0 && u < 1
    const time = $(".bar-time")
    // at rest the real text shows, drawn at its own size
    slot.style.visibility = u === 0 ? "visible" : "hidden"
    flyer.style.visibility = moving ? "visible" : "hidden"
    if (time) time.style.opacity = u === 1 ? 1 : 0
    if (!moving) return
    if (!from) clockEnds()
    if (!from) return
    const t = EASE.travel(u)
    const w = mix(from.w, from.tw, t), h = mix(from.h, from.th, t)
    const x = mix(from.x, from.tx, t) - w / 2
    const y = mix(from.y, from.ty, t) + Math.sin(Math.PI * t) * vh * (26 / 864) - h / 2
    const k = ramp(t, 0.72, 0.92)
    serif.style.transform = `translate(${x}px, ${y}px) scale(${w / from.sw}, ${h / from.sh})`
    sans.style.transform = `translate(${x}px, ${y}px) scale(${w / from.tw}, ${h / from.th})`
    serif.style.opacity = Math.sqrt(1 - k)
    sans.style.opacity = Math.sqrt(k)
  }

  // blur dies under a faded parent, so the cards fade one by one instead of their workspace
  const cards = spaces.map((w) => $$(".card, .window, .lnch, .finds", w).filter((c) => !c.parentElement.closest(".card, .window, .lnch")))
  const dockParts = $$(".dock-bg, .dock-items", dock)
  const fade = (nodes, v) => nodes.forEach((n) => n.fadeAt !== v && ((n.fadeAt = v), (n.style.opacity = v === 1 ? "" : v)))
  const inert = (n, v) => n.inert !== v && (n.inert = v)

  // ── the stop. `ws` is where the view is going; the lock screen and the end remember it
  let ws = 0, locked = true, ended = false
  let coord = { 0: 0 } // places along the row. A jump puts its target next door, so nothing flies past

  function draw() {
    if (!T.desk()) return flow()
    const u = unlock.v, c = shut.v, ms = c * CLOSE
    if (!running.has(pos)) coord = { [ws]: coord[ws] }

    const gone = ramp(u, 0, 0.3)
    fade([rest, lockRepo], 1 - gone)
    fade([lockDim], 1 - ramp(u, 0, 0.8))
    lock.style.visibility = u >= 1 ? "hidden" : ""
    inert(lock, !locked)
    fly(u)

    // around the clock everything only fades
    const here = ramp(u, 0.35, 0.9) * (1 - ramp(ms, 0, 160))
    bar.style.opacity = here
    fade(dockParts, here)
    bar.style.visibility = dock.style.visibility = here ? "" : "hidden"
    const busy = locked || ended
    inert(bar, busy)
    inert(dock, busy)

    spaces.forEach((w, i) => {
      const x = i in coord ? (coord[i] - pos.v) * (vw + GAP) : vw * 2
      const on = Math.abs(x) < vw + GAP && ms < 160
      // the current workspace stays focusable under the lock screen, so Tab carries on into it
      w.style.visibility = on && (here > 0 || i === ws) ? "" : "hidden"
      w.style.transform = on && x ? `translate3d(${snap(x)}px,0,0)` : "none"
      if (on) fade(cards[i], here)
      inert(w, i !== ws || ended)
      w.style.pointerEvents = busy ? "none" : ""
    })

    off.style.visibility = c > 0 ? "visible" : "hidden"
    if (c > 0) {
      aperture(panels.off, EASE.opening(ramp(ms, 0, 640)), mark.y)
      offMark.children[0].children[1].style.opacity = ramp(ms, 640, 800)
      offMark.children[0].children[0].style.opacity = ramp(ms, 640, 800)
      offBody.style.opacity = EASE.std(ramp(ms, 1000, CLOSE))
    }
    off.style.pointerEvents = ended ? "auto" : "none"
    inert(off, !ended)
  }

  // ── moving
  function slide(i) {
    const at = coord[ws], instant = unlock.v === 0 || shut.v === 1 || !T.desk()
    if (i !== ws) {
      if (instant) {
        coord = { [i]: 0 }
        pos.jump(0)
      } else {
        const next = at + Math.sign(i - ws)
        for (const k in coord) if (+k !== i && coord[k] === next) delete coord[k]
        if (!(i in coord) || Math.abs(coord[i] - pos.v) >= 1) coord[i] = next
        pos.run(coord[i], SLIDE, EASE.in)
      }
      ws = i
      T.closeStack()
    }
    set({ ws: i, app: spaces[i].dataset.app })
    T.arrive(i)
  }
  function goTo(i) {
    T.closeMenus()
    from = null
    slide(i)
    locked = ended = false
    unlock.run(1, UNLOCK * (1 - unlock.v))
    shut.run(0, REOPEN * shut.v)
    ask()
  }
  function goLock() {
    T.closeMenus()
    T.closeStack()
    T.leave()
    from = null
    document.activeElement?.blur?.()
    locked = true
    ended = false
    unlock.run(0, LOCK * unlock.v)
    shut.run(0, REOPEN * shut.v)
    ask()
  }
  function goEnd() {
    T.closeMenus()
    T.closeStack()
    T.leave()
    document.activeElement?.blur?.()
    locked = false
    ended = true
    if (unlock.v < 1) unlock.jump(1)
    shut.run(1, CLOSE * (1 - shut.v))
    ask()
  }
  function step(d) {
    if (locked) return d > 0 && goTo(ws)
    if (ended) return d < 0 && goTo(ws)
    const n = ws + d
    n < 0 ? goLock() : n > LAST ? goEnd() : goTo(n)
  }

  // ── the wheel. One gesture is one step: a notch of a mouse, or one push on a touchpad however far it glides
  const GLIDE_GAP = 160, NOTCH_GAP = 350, PUSH = 30
  let g = { last: -1e9, notch: false, sum: 0, fired: 0, level: 0, low: 0, held: false }
  let lastNotch = -1e9
  const blocked = () => booting || !$("#launcher").hidden || $("#keys").open
  // a list under the pointer that can still scroll that way keeps the wheel
  const scrolls = (n, d) => {
    for (; n instanceof Element && n !== document.body; n = n.parentElement) {
      if (n.scrollHeight - n.clientHeight < 2 || !/auto|scroll/.test(getComputedStyle(n).overflowY)) continue
      if (d > 0 ? n.scrollTop + n.clientHeight < n.scrollHeight - 1 : n.scrollTop > 0) return true
    }
    return false
  }
  function wheel(e) {
    if (!T.desk() || e.ctrlKey || blocked()) return
    // read before deltaMode: Firefox only reports whole lines to pages that ask for the mode first
    const side = Math.abs(e.deltaX) > Math.abs(e.deltaY)
    const d = side ? e.deltaX : e.deltaY, turn = side ? e.wheelDeltaX : e.wheelDeltaY
    if (!d) return
    const now = e.timeStamp, size = Math.abs(d), fresh = now - g.last > GLIDE_GAP
    if (fresh) g = { notch: !!turn && turn % 120 === 0, sum: 0, fired: 0, level: size, low: size, held: false }
    g.last = now
    if (!side && scrolls(e.target, d)) return (g.held = true)
    if (g.held) return
    if (g.notch) {
      if (now - lastNotch < NOTCH_GAP) return
      lastNotch = now
      return step(Math.sign(d))
    }
    g.level = g.level * 0.6 + size * 0.4
    if (g.fired) {
      g.low = Math.min(g.low, g.level)
      // after a step the glide is ignored, until a new push: the other way, or clearly harder than it had become
      const turned = Math.sign(d) !== g.way && size > 3
      const again = now - g.fired > 260 && g.level > g.low * 2.2 + 8
      if (!turned && !again) return
      g.fired = 0
      g.sum = 0
    }
    g.sum = Math.sign(g.sum) === -Math.sign(d) ? d : g.sum + d
    if (Math.abs(g.sum) < PUSH) return
    g.fired = now
    g.way = Math.sign(d)
    g.low = g.level
    step(g.way)
  }
  addEventListener("wheel", wheel, { passive: true })

  // a laptop with a touch screen
  let touch = null
  addEventListener("touchstart", (e) => (touch = e.touches.length === 1 && !blocked() ? { x: e.touches[0].clientX, y: e.touches[0].clientY, on: e.target } : null), { passive: true })
  addEventListener("touchend", (e) => {
    if (!touch || !T.desk()) return
    const dx = touch.x - e.changedTouches[0].clientX, dy = touch.y - e.changedTouches[0].clientY
    const d = Math.abs(dx) > Math.abs(dy) ? dx : dy
    if (Math.abs(d) > 50 && !touch.on.closest("input, .floating") && !scrolls(touch.on, d)) step(Math.sign(d))
    touch = null
  })

  addEventListener("keydown", (e) => {
    if (!T.desk() || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || blocked()) return
    const on = e.target
    if (on.closest?.("input, textarea, #menus")) return
    if (locked && e.key === "Enter" && !on.closest?.("a, button")) return goTo(ws)
    if (e.key === " " && on.closest?.("a, button, [role='option']")) return
    const d = { ArrowDown: 1, ArrowRight: 1, PageDown: 1, " ": e.shiftKey ? -1 : 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 }[e.key]
    if (!d && e.key !== "Home" && e.key !== "End") return
    e.preventDefault()
    if (e.repeat && running.size) return
    d ? step(d) : e.key === "Home" ? goLock() : goEnd()
  })

  // ── phones, reduced motion, small windows: an ordinary scroll
  const targets = IDS.map((id) => $("#" + id))
  const smooth = () => (T.still() ? "auto" : "smooth")
  function flow() {
    const mid = vh * 0.45
    let at = 0
    targets.forEach((t, i) => t.getBoundingClientRect().top < mid && (at = i))
    if (at !== state.ws) set({ ws: at, app: spaces[at].dataset.app })
    const onLock = lock.getBoundingClientRect().bottom > vh * 0.4
    bar.style.visibility = dock.style.visibility = onLock ? "hidden" : ""
  }
  addEventListener("scroll", () => !T.desk() && ask(), { passive: true })

  // ── what the bar, the dock and the keys ask for
  T.go = (i) => {
    if (T.desk()) return goTo(i)
    if (state.ws !== i || scrollY < targets[0].offsetTop) targets[i].scrollIntoView({ behavior: smooth() })
  }
  T.lock = () => (T.closeMenus(), T.desk() ? goLock() : scrollTo({ top: 0, behavior: smooth() }))
  T.shutdown = () => (T.desk() ? goEnd() : off.scrollIntoView({ behavior: smooth() }))
  T.restart = () => {
    T.closeMenus()
    if (T.desk()) {
      goLock()
      unlock.jump(0)
      shut.jump(0)
    } else scrollTo({ top: 0, behavior: "instant" })
    boot()
  }
  // the bar and dock are no use on the lock screen: unlock first, without the show
  T.reveal = () => {
    if (T.desk()) {
      if (!locked && !ended) return
      goTo(ws)
      unlock.jump(1)
      shut.jump(0)
      draw()
    } else if (scrollY < targets[0].offsetTop - vh * 0.6) {
      targets[0].scrollIntoView()
      draw()
    }
  }

  $(".lock-pass").onsubmit = (e) => {
    e.preventDefault()
    $("#pw").value = ""
    $("#pw").blur()
    T.desk() ? goTo(ws) : targets[0].scrollIntoView({ behavior: smooth() })
  }
  addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]')
    if (!a || !T.desk()) return
    const id = a.getAttribute("href").slice(1), i = IDS.indexOf(id)
    if (i < 0 && id !== "lock") return
    e.preventDefault()
    i < 0 ? goLock() : goTo(i)
    if (a.classList.contains("skip")) {
      T.reveal()
      $(".w-about").focus({ preventScroll: true })
    }
  })
  // Tab from the lock screen lands on the desktop under it: unlock
  addEventListener("focusin", (e) => {
    if (!T.desk()) return
    $("#stage").scrollTop = $("#stage").scrollLeft = 0
    if (locked && e.target.closest?.(".ws") && e.target.matches(":focus-visible")) goTo(ws)
  })

  // ── startup: the mark holds, then its block opens into the desktop
  let booting = 0
  function boot() {
    if (T.still()) return root.classList.remove("booting")
    root.classList.add("booting")
    const box = $("#boot"), svg = $("svg", box), block = $(".block", box), line = $(".line", box)
    const me = (booting = performance.now())
    const HOLD = 900, OPEN = 900
    box.style.animation = "none"
    mark.size = Math.max(84, Math.min(150, Math.round((vh * 132) / 864)))
    root.style.setProperty("--mark", mark.size + "px")
    const skips = ["wheel", "keydown", "pointerdown", "touchstart"]
    const done = () => {
      if (me !== booting) return
      for (const ev of skips) removeEventListener(ev, done)
      root.classList.remove("booting")
      // the same push that skipped it does not also unlock
      setTimeout(() => me === booting && (booting = 0), g.last > 0 ? 0 : 200)
    }
    for (const ev of skips) addEventListener(ev, done, { passive: true })
    let t0
    const play = (now) => {
      if (me !== booting || !root.classList.contains("booting")) return
      t0 ??= now
      const ms = now - t0
      block.style.opacity = 1 - ramp(ms, HOLD - 160, HOLD)
      line.style.opacity = 1 - ramp(ms, HOLD, HOLD + 260)
      svg.style.opacity = ramp(ms, 0, 200)
      if (ms < HOLD - 160) panels.boot.forEach((p) => (p.style.transform = "none"))
      else aperture(panels.boot, 1 - EASE.opening(ramp(ms, HOLD, HOLD + OPEN)), (vh - mark.size) / 2)
      ms < HOLD + OPEN ? requestAnimationFrame(play) : done()
    }
    requestAnimationFrame(play)
  }

  let resizing
  addEventListener("resize", () => {
    clearTimeout(resizing)
    resizing = setTimeout(() => {
      if ((matchMedia(DESK).matches && !matchMedia("(pointer: coarse)").matches) !== T.desk()) return location.reload()
      measure()
      ask()
    }, 60)
  })
  const minute = () => {
    const time = new Date().toTimeString().slice(0, 5)
    $(".lock-date").textContent = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "")
    if (slot.textContent !== time) {
      slot.textContent = time
      from = null
    }
  }
  minute()
  T.ticks.push(minute)
  T.on((k) => {
    if (k.includes("dockPos") || k.includes("dockSize")) measure()
  })

  measure()
  const i = IDS.indexOf(location.hash.slice(1))
  if (T.desk() && i >= 0) {
    goTo(i)
    unlock.jump(1)
  }
  draw()
  if (root.classList.contains("booting")) boot()
  document.fonts?.ready.then(() => {
    measure()
    draw()
  })
})()
