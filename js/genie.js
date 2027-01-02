// The pour: a minimized window runs into its tile in the dock, row by row. The arithmetic is the shell's own
// (native/dockfx/pour.h). The window is drawn from a snapshot, on whole device pixels, so text stays text.
;(() => {
  const { $, mix, EASE } = T
  const MS = 320, SPREAD = 0.6, KNEE = 0.15, HANDOVER = 0.8
  const turn = (u) => (u <= 0 ? 0 : u < 2 * KNEE ? (u * u) / (4 * KNEE) : Math.min(1, u - KNEE))
  const handover = (t) => {
    const u = T.ramp(t, HANDOVER, 1)
    return u * u * (3 - 2 * u)
  }

  // ── a picture of a window: its markup and the page's own rules in an SVG
  const dataUrl = async (url) => {
    const r = await fetch(url)
    if (!r.ok) throw new Error(url)
    const blob = await r.blob()
    return new Promise((ok, no) => {
      const f = new FileReader()
      f.onload = () => ok(f.result)
      f.onerror = no
      f.readAsDataURL(blob)
    })
  }
  let kit = null
  const makeKit = async () => {
    const sheet = [...document.styleSheets].find((s) => s.href?.includes("tacet.css"))
    const [mono, wall] = await Promise.all([dataUrl("assets/fonts/jetbrains-mono.woff2"), dataUrl("assets/wall/thumb.webp")])
    // plain rules only: a media rule would answer to the picture's size, not the page's
    const rules = [...sheet.cssRules].filter((r) => r instanceof CSSStyleRule && !/#(bar|menus|launcher|off|boot|lock|dock|keys|wall)\b/.test(r.selectorText)).map((r) => r.cssText)
    return `@font-face{font-family:"Tacet Mono";src:url(${mono}) format("woff2")}` + rules.join("").replace(/url\("?[^)"]*assets\/wall\/[^)"]*"?\)/g, `url(${wall})`)
  }
  T.warmGenie = () => (kit ??= makeKit().catch(() => null))

  T.snapshot = async (w) => {
    const css = await T.warmGenie()
    if (!css) return null
    const W = w.offsetWidth, H = w.offsetHeight, d = devicePixelRatio
    const copy = w.cloneNode(true)
    copy.removeAttribute("tabindex")
    copy.style.cssText = `left:0;top:0;width:${W}px;height:${H}px;box-shadow:inset 0 0 0 1px var(--edge);backdrop-filter:none;background:rgb(24 28 33 / .9)`
    const body = $(".win-body", copy)
    if (body) Object.assign(body.style, { width: W + "px", height: H + "px" })
    w.querySelectorAll("input").forEach((n, i) => copy.querySelectorAll("input")[i].setAttribute("value", n.value))
    const html = new XMLSerializer().serializeToString(copy)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * d}" height="${H * d}" viewBox="0 0 ${W} ${H}"><style><![CDATA[${css}]]></style><foreignObject width="${W}" height="${H}"><div xmlns="http://www.w3.org/1999/xhtml" class="js desk" style="color:#fff"><div class="tiles" style="position:relative;width:${W}px;height:${H}px">${html}</div></div></foreignObject></svg>`
    const img = new Image()
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)
    await img.decode()
    // one flat bitmap: drawing the SVG again for every row would lay it out every time
    const c = document.createElement("canvas")
    c.width = Math.round(W * d)
    c.height = Math.round(H * d)
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height)
    return c
  }

  // ── pouring. t runs 0 (the window) to 1 (the tile), and back
  const canvas = $("#pour"), ctx = canvas.getContext("2d")
  const pours = new Map()
  let asked = 0, last = 0
  const fit = () => {
    const d = devicePixelRatio, w = Math.round(innerWidth * d), h = Math.round(innerHeight * d)
    if (canvas.width !== w || canvas.height !== h) (canvas.width = w), (canvas.height = h)
    else ctx.clearRect(0, 0, w, h)
    ctx.imageSmoothingQuality = "high"
    return d
  }
  function row(p, d) {
    const { img, win, icon, side, t } = p
    const A = side ? "x" : "y", L = side ? "w" : "h", C = side ? "y" : "x", X = side ? "h" : "w"
    const e = EASE.std(t)
    const a0 = Math.round(mix(win[A], icon[A], e) * d)
    const n = Math.max(1, Math.round((mix(win[A], icon[A], e) + mix(win[L], icon[L], e)) * d) - a0)
    const length = side ? img.width : img.height, across = side ? img.height : img.width
    ctx.globalAlpha = 1 - handover(t)
    for (let i = 0; i < n; i++) {
      const v = (i + 0.5) / n
      const lead = side === "left" ? 1 - v : v // the end nearest the dock goes first
      const q = EASE.std(turn(t * (1 + SPREAD + KNEE) - (1 - lead) * SPREAD))
      const c = mix(win[C], icon[C], q) * d, s = mix(win[X], icon[X], q) * d
      const from = (i / n) * length, span = Math.max(1, length / n)
      if (side) ctx.drawImage(img, Math.min(from, length - span), 0, span, across, a0 + i, c, 1, s)
      else ctx.drawImage(img, 0, Math.min(from, length - span), across, span, c, a0 + i, s, 1)
    }
  }
  function tick(now) {
    asked = 0
    const d = fit(), dt = Math.min(40, last ? now - last : 8)
    last = now
    for (const [id, p] of pours) {
      p.t = Math.max(0, Math.min(1, p.t + (p.dir * dt) / MS))
      p.tile?.style.setProperty("opacity", handover(p.t))
      if (p.dir > 0 ? p.t >= 1 : p.t <= 0) {
        pours.delete(id)
        p.done?.()
      } else row(p, d)
    }
    if (pours.size) asked = requestAnimationFrame(tick)
    else last = 0
  }
  /** dir 1 pours the window into the dock, -1 back out. Asked again on the way, it turns round where it is */
  T.pour = (id, dir, o) => {
    const was = pours.get(id)
    was?.cancel?.()
    pours.set(id, { ...o, dir, t: was ? was.t : dir > 0 ? 0 : 1 })
    asked ||= requestAnimationFrame(tick)
  }
  T.pouring = (id) => pours.has(id)
})()
