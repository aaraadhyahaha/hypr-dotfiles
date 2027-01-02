// The launcher, to the shell's own measures (widget/launcher/Launcher.tsx, styles/_launcher.scss).
// It opens, searches and changes mode in one frame: nothing in it moves.
;(() => {
  const { $, $$, el, icon, state, set, esc } = T
  const SYM = (s) => ({ gl: icon(s) })
  const PIC = (s) => ({ img: s })
  const APPLIST = [
    ["files", "Files", "Browse files with Yazi"], ["firefox", "Firefox", "Web browser"], ["kitty", "kitty", "Terminal"], ["zed", "Zed", "Code editor"],
    ["obsidian", "Obsidian", "Notes"], ["papers", "Papers", "Documents"], ["clocks", "Clocks", "Timers and alarms"], ["weather", "Weather", "Forecast"], ["system", "Settings", "Change how Tacet behaves", "configure"],
  ].map(([id, t, sub, also]) => ({ t, sub, also, ...PIC(id), hint: "Open", run: () => T.launch(id) }))
  const toggle = (t, key, s) => ({ t, ...SYM(s), sw: key, hint: "Toggle", keep: true, run: () => set({ [key]: !state[key] }) })
  const ACTIONS = () => [
    toggle("Wi-Fi", "wifi", "wifi"), { ...toggle("Do Not Disturb", "dnd", "nightlight"), also: "notifications quiet" }, { ...toggle("Night Light", "night", "wb_twilight"), also: "warm" },
    { t: "Lock Screen", ...SYM("lock"), hint: "Lock", run: () => T.lock() },
    { t: "Keyboard Shortcuts", ...SYM("keyboard"), hint: "Open", run: () => T.keys() },
    { t: "Open Repository", sub: "github.com/aaraadhyahaha/hypr-dotfiles", ...SYM("desktop_windows"), hint: "Open", run: () => (location.href = T.REPO) },
    { t: "Shut Down", ...SYM("power_settings_new"), hint: "Shut down", confirm: true, run: () => T.shutdown() },
  ]
  const FILES = [
    ["wave-print.jpg", "Image · 58 KB", "c"], ["amber-print.jpg", "Image · 71 KB", "a"], ["slate-print.jpg", "Image · 61 KB", "b"], ["packing-list.txt", "Text · 6 B", "", "Wool socks\nCharger\nThe small notebook"],
  ].map(([t, sub, img, text]) => ({ t, sub, ...PIC(img ? "image" : "text"), hint: "Open", preview: { pic: img, text, meta: "~/Downloads" }, run: () => T.openWindow("files") }))
  const PDFS = [["lamp-notes.pdf", "PDF · 4 pages"], ["garden-plan.pdf", "PDF · 2 pages"], ["rests-and-silences.pdf", "PDF · 11 pages"]].map(([t, sub]) => ({ t, sub, ...PIC("pdf"), hint: "Open", run: () => T.toast(t, "A made-up file. Nothing to open.", "pdf") }))
  const CLIPS = [
    ["The quiet parts of a desktop matter most.", "Text · 42 characters"], ['git commit -m "calmer motion"', "Text · 29 characters"],
    ["Lemon risotto: arborio, stock, one lemon, parmesan", "Text · 50 characters"], ["#cdbdff", "Text · 7 characters"], ["https://wiki.hypr.land", "Link"],
  ].map(([t, sub]) => ({ t, sub, ...SYM("content_paste"), hint: "Copy", preview: { text: t, meta: sub }, run: () => { navigator.clipboard?.writeText(t).catch(() => {}); return "Copied" } }))
  const EMOJI = [["☕", "coffee"], ["🌿", "herb leaf plant"], ["🎼", "music score"], ["🔇", "muted silent"], ["🌙", "moon night"], ["✨", "sparkles"], ["🚀", "rocket"], ["🐧", "penguin linux"], ["🔒", "lock"], ["🕯", "candle lamp"]]

  const UNITS = { km: ["m", 1000], mi: ["m", 1609.344], m: ["m", 1], ft: ["m", 0.3048], cm: ["m", 0.01], in: ["m", 0.0254], kg: ["g", 1000], lb: ["g", 453.59237], g: ["g", 1], oz: ["g", 28.349523], gb: ["b", 1e9], gib: ["b", 1073741824], mb: ["b", 1e6], mib: ["b", 1048576], h: ["s", 3600], min: ["s", 60], s: ["s", 1] }
  const round = (n) => +n.toPrecision(7)
  function calc(src) {
    const u = /^\s*(-?[\d.]+)\s*([a-z°]+)\s+(?:to|in)\s+([a-z°]+)\s*$/i.exec(src)
    if (u) {
      const n = +u[1], a = u[2].toLowerCase().replace("°", ""), b = u[3].toLowerCase().replace("°", "")
      if (a === "c" && b === "f") return `${round(n * 1.8 + 32)} °F`
      if (a === "f" && b === "c") return `${round((n - 32) / 1.8)} °C`
      if (UNITS[a] && UNITS[b] && UNITS[a][0] === UNITS[b][0]) return `${round((n * UNITS[a][1]) / UNITS[b][1])} ${b}`
      return null
    }
    // arithmetic, by a small parser: no eval
    const tok = src.match(/\d+\.?\d*|\.\d+|[-+*/^()%]/g)
    if (!tok || tok.join("") !== src.replace(/\s/g, "")) return null
    let i = 0
    const atom = () => {
      const t = tok[i++]
      if (t === "-") return -atom()
      if (t === "(") {
        const v = sum()
        i++
        return v
      }
      return parseFloat(t)
    }
    const pow = () => { let v = atom(); while (tok[i] === "^") (i++, (v = v ** atom())); return v }
    const prod = () => { let v = pow(); while ("*/%".includes(tok[i] || " ")) { const o = tok[i++], r = pow(); v = o === "*" ? v * r : o === "/" ? v / r : v % r } return v }
    const sum = () => { let v = prod(); while ("+-".includes(tok[i] || " ")) { const o = tok[i++], r = prod(); v = o === "+" ? v + r : v - r } return v }
    const v = sum()
    return Number.isFinite(v) ? String(round(v)) : null
  }

  const match = (list, q) => {
    const s = q.toLowerCase()
    const score = (x) => { const t = x.t.toLowerCase(); return t.startsWith(s) ? 0 : t.split(/[\s-]/).some((w) => w.startsWith(s)) ? 1 : t.includes(s) ? 2 : s.length > 1 && x.also?.includes(s) ? 3 : 9 }
    return s ? list.filter((x) => score(x) < 9).sort((a, b) => score(a) - score(b)) : list
  }
  // typed actions: timer 10m tea · vol 30 · wifi off · focus 25
  function typed(q) {
    let m
    if ((m = /^timer\s+(\d+)\s*(s|m|h)?\s*(.*)$/i.exec(q))) {
      const secs = +m[1] * { s: 1, m: 60, h: 3600 }[(m[2] || "m").toLowerCase()]
      if (secs > 0) return { t: `Start a ${m[1]}${(m[2] || "m").toLowerCase()} timer${m[3] ? ", " + m[3] : ""}`, ...SYM("timer"), hint: "Start", run: () => (set({ focusLen: secs, focusLeft: secs, focusOn: true }), "Timer started, see the bar") }
    }
    if ((m = /^focus\s+(\d+)$/i.exec(q)) && +m[1] > 0) return { t: `Focus for ${m[1]} minutes`, ...SYM("target"), hint: "Start", run: () => (set({ focusLen: m[1] * 60, focusLeft: m[1] * 60, focusOn: true }), "Focus started, see the bar") }
    if ((m = /^vol(?:ume)?\s+(\d+)$/i.exec(q))) { const v = Math.min(100, +m[1]); return { t: `Set volume to ${v}%`, ...SYM("volume_up"), hint: "Set", run: () => (set({ vol: v }), `Volume ${v}%`) } }
    if ((m = /^(wifi|bluetooth|dnd|night)\s+(on|off)$/i.exec(q))) {
      const key = { wifi: "wifi", bluetooth: "bt", dnd: "dnd", night: "night" }[m[1].toLowerCase()], on = m[2].toLowerCase() === "on"
      const name = { wifi: "Wi-Fi", bt: "Bluetooth", dnd: "Do Not Disturb", night: "Night Light" }[key]
      return { t: `Turn ${name} ${on ? "on" : "off"}`, ...SYM(key === "bt" ? "bluetooth" : key === "dnd" ? "nightlight" : key === "night" ? "wb_twilight" : "wifi"), hint: "Run", run: () => (set({ [key]: on }), `${name} is ${on ? "on" : "off"}`) }
    }
  }

  // ── modes, as on the desktop: four buttons, and characters that open one
  const MODES = [["apps", "apps", "Apps"], ["files", "draft", "Files"], ["actions", "bolt", "Actions"], ["clips", "content_paste", "Clipboard"]]
  const PREFIX = { "=": "calc", ":": "emoji", ">": "shell", "/": "files", ",": "pdfs" }
  const TYPED = { calc: "=", emoji: ":", shell: ">", pdfs: "," }
  const HINT = { all: "Search", apps: "Search apps", files: "Search files", pdfs: "Search PDFs", actions: "Search actions", clips: "Search clipboard", calc: "Calculate or convert", emoji: "Search emoji", shell: "Run a command" }
  const PREVIEWED = ["files", "pdfs", "clips"]
  const copy = (v, said) => () => {
    navigator.clipboard?.writeText(v).catch(() => {})
    return said || "Copied"
  }
  const sumRow = (q) => {
    const v = /\d/.test(q) ? calc(q) : null
    return v === null || v === q.trim() ? null : { t: v, sub: q.trim(), ...SYM("speed"), hint: "Copy", run: copy(v) }
  }
  // [heading, rows, look]
  function results(q, mode) {
    q = q.trim()
    switch (mode) {
      case "apps": return q ? [["Apps", match(APPLIST, q), "grid"]] : [["Most used", APPLIST.slice(0, 4), "grid"], ["All apps", APPLIST.slice(4), "grid"]]
      case "files": return [[q ? "Files" : "Recent files", match(FILES, q), "tall"]]
      case "pdfs": return [[q ? "PDFs" : "Recent PDFs", match(PDFS, q), "tall"]]
      case "actions": return [["Actions", match(ACTIONS(), q)]]
      case "clips": return [["Clipboard", match(CLIPS, q), "tall"]]
      case "calc": { const s = sumRow(q); return s ? [["", [s], "hit"]] : [] }
      case "shell": return q ? [["", [{ t: q, sub: "Runs in kitty", ...PIC("kitty"), hint: "Run", run: () => "Nothing runs here. On the desktop it would." }], "hit"]] : []
      case "emoji": return [["Emoji", EMOJI.filter((e) => e[1].includes(q.toLowerCase())).map(([c, n]) => ({ t: n.split(" ")[0], gl: c, hint: "Copy", run: copy(c, "Copied " + c) }))]]
    }
    if (!q) return []
    const sum = sumRow(q)
    if (sum) return [["", [sum], "hit"]]
    const act = typed(q)
    if (act) return [["Top hit", [act], "hit"]]
    const apps = match(APPLIST, q), acts = match(ACTIONS(), q), files = q.length > 1 ? match(FILES, q) : []
    // shut down is never the top hit
    const top = [...apps, ...acts.filter((a) => !a.confirm), ...files][0]
    const but = (list) => list.filter((a) => a !== top).slice(0, 3)
    return [["Top hit", top ? [top] : [], "hit"], ["Apps", but(apps)], ["Actions", but(acts)], ["Files", but(files)]]
  }

  const COLS = 6
  const SPOT = { a: "20% 40%", b: "55% 70%", c: "78% 20%" }
  let uid = 0
  function makeLauncher(onDone) {
    const id = "lnch" + uid++
    const root = el("div", "lnch")
    root.innerHTML = `<div class="lnch-field"><span class="lnch-lead" aria-hidden="true"></span><div class="lnch-entry"><span class="lnch-ghost" aria-hidden="true"></span><input type="text" role="combobox" aria-expanded="false" aria-controls="${id}" aria-label="Search apps, actions and files" autocomplete="off" autocapitalize="off" spellcheck="false"></div><div class="modes" role="group" aria-label="Mode">${MODES.map(([m, i, n]) => `<button type="button" data-mode="${m}" aria-label="${n}" title="${n}">${icon(i)}</button>`).join("")}</div></div><div class="lnch-body" hidden><div class="lnch-list" role="listbox" id="${id}" aria-label="Results"></div><div class="lnch-pane" aria-hidden="true" hidden></div></div><div class="lnch-foot" hidden><span class="hint"></span><kbd>↵</kbd></div>`
    const input = $("input", root), list = $(".lnch-list", root), pane = $(".lnch-pane", root), body = $(".lnch-body", root), foot = $(".lnch-foot", root), ghost = $(".lnch-ghost", root), lead = $(".lnch-lead", root)
    let mode = "all", sel = 0, flat = [], armed = null, demo = false

    const select = (i, reveal) => {
      sel = flat.length ? Math.max(0, Math.min(flat.length - 1, i)) : 0
      const opts = $$(".opt", list)
      opts.forEach((o, k) => o.setAttribute("aria-selected", k === sel))
      const cur = flat[sel]?.it
      cur ? input.setAttribute("aria-activedescendant", `${id}-${sel}`) : input.removeAttribute("aria-activedescendant")
      if (reveal && opts[sel]) {
        const o = opts[sel], y = o.offsetTop
        if (y < list.scrollTop + 28) list.scrollTop = sel ? y - 28 : 0
        else if (y + o.offsetHeight + 6 > list.scrollTop + list.clientHeight) list.scrollTop = y + o.offsetHeight + 6 - list.clientHeight
      }
      if (cur) $(".hint", foot).textContent = armed === cur.t ? "Press again to confirm" : cur.hint
      const p = PREVIEWED.includes(mode) && cur
      if (p) pane.innerHTML = `${cur.preview?.pic ? `<div class="pic" style="background-position:${SPOT[cur.preview.pic]}"></div>` : `<pre>${esc(cur.preview?.text || "A made-up file.")}</pre>`}<b>${esc(cur.t)}</b><small>${esc(cur.sub)}</small>`
    }
    const render = () => {
      const q = input.value, two = PREVIEWED.includes(mode)
      const secs = results(q, mode).filter((s) => s[1].length)
      const typedLead = TYPED[mode]
      lead.innerHTML = typedLead || icon(MODES.find((m) => m[0] === mode)?.[1] || "search")
      input.placeholder = HINT[mode]
      $$(".modes button", root).forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === mode))
      list.textContent = ""
      flat = []
      let line = 0
      for (const [head, items, look = ""] of secs) {
        if (head) list.append(el("div", "lnch-head", head))
        const into = look === "grid" ? el("div", "lnch-grid") : list
        if (into !== list) list.append(into)
        items.forEach((it, k) => {
          const i = flat.length
          if (k && (look !== "grid" || k % COLS === 0)) line++
          flat.push({ it, line, col: look === "grid" ? k % COLS : 0 })
          const pic = it.img ? T.img(it.img) : `<span class="gl">${it.gl}</span>`
          const o = el("div", "opt " + look, `<span class="tile">${pic}</span><span class="txt"><span>${esc(it.t)}</span>${it.sub && (look === "hit" || look === "tall") ? `<small>${esc(it.sub)}</small>` : ""}</span>${it.sw ? `<span class="lsw${state[it.sw] ? " on" : ""}"></span>` : ""}`)
          o.id = `${id}-${i}`
          o.setAttribute("role", "option")
          // rows appearing under a still pointer don't take the selection
          o.onpointermove = (e) => e.pointerType === "mouse" && (e.movementX || e.movementY) && sel !== i && ((armed = null), select(i))
          o.onclick = () => (select(i), run())
          into.append(o)
        })
        line++
      }
      const none = !flat.length && q.trim()
      if (none) list.append(el("div", "lnch-msg", `${icon("search_off")}<b>No results for “${esc(q.trim())}”</b><span>${mode === "all" ? "Try fewer letters" : "Backspace in an empty field searches everything"}</span>`))
      body.hidden = !flat.length && !none
      foot.hidden = !flat.length
      pane.hidden = !(two && flat.length)
      root.classList.toggle("two", two && !!flat.length)
      input.setAttribute("aria-expanded", !body.hidden)
      // the top hit's name, completed in grey after the caret
      const name = mode === "all" && flat[0]?.it.sub !== q.trim() ? flat[0]?.it.t || "" : ""
      const more = q && name.length > q.length && name.toLowerCase().startsWith(q.toLowerCase()) ? name.slice(q.length) : ""
      ghost.innerHTML = `<i>${esc(q)}</i>${demo ? `<u></u>` : ""}${esc(more)}`
      select(Math.min(sel, Math.max(0, flat.length - 1)))
    }
    const go = (m, text) => {
      mode = m
      sel = 0
      armed = null
      list.scrollTop = 0
      input.value = text
      render()
    }
    function run() {
      const it = flat[sel]?.it
      if (!it) return
      if (it.confirm && armed !== it.t) {
        armed = it.t
        return select(sel)
      }
      armed = null
      if (it.keep) {
        it.run()
        return render()
      }
      // it closes first, so whatever the action opens keeps the keyboard; the one on workspace 3 clears instead
      onDone ? onDone() : go("all", "")
      const said = it.run()
      if (typeof said === "string") T.toast("Launcher", said)
    }
    input.oninput = () => {
      const q = input.value.trimStart(), m = mode === "all" && PREFIX[q[0]]
      m ? go(m, q.slice(1).trimStart()) : go(mode, input.value)
    }
    input.onkeydown = (e) => {
      const grid = flat[sel]?.col !== undefined && $(".lnch-grid", list)
      const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]
      if (d && flat.length) {
        e.preventDefault()
        armed = null
        const at = flat[sel], on = flat.filter((f) => f.line === at.line + d)
        // round the ends, and straight up and down in the grid
        const next = on.length ? on[Math.min(on.length - 1, at.col)] : d > 0 ? flat[0] : flat.at(-1)
        select(flat.indexOf(next), true)
      } else if (grid && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault()
        select(sel + (e.key === "ArrowRight" ? 1 : -1), true)
      } else if (e.key === "Enter") {
        e.preventDefault()
        if (!e.repeat) run()
      } else if (e.key === "Backspace" && !input.value && mode !== "all") {
        e.preventDefault()
        go("all", "")
      } else if (e.key === "Escape") {
        e.preventDefault()
        if (onDone) onDone()
        else if (input.value || mode !== "all") go("all", "")
        else input.blur()
      }
    }
    $$(".modes button", root).forEach((b) => {
      b.onpointerdown = (e) => e.preventDefault()
      b.onclick = () => {
        go(mode === b.dataset.mode ? "all" : b.dataset.mode, input.value)
        input.focus({ preventScroll: true })
      }
    })
    // anywhere on the panel keeps the keyboard in the field
    root.addEventListener("pointerdown", (e) => {
      if (e.target === input) return
      e.preventDefault()
      if (!T.narrow()) input.focus({ preventScroll: true })
    })
    render()
    T.on((k) => k.some((x) => ["wifi", "dnd", "night"].includes(x)) && render())
    const type = (q) => {
      mode = "all"
      input.value = q
      input.oninput()
    }
    return { root, input, type, clear: () => go("all", ""), demo: (v) => ((demo = v), render()) }
  }

  // ── on workspace 3 it is open, and types a little by itself until the visitor takes over
  const home = $(".launcher-home")
  const inline = makeLauncher()
  home.textContent = ""
  home.append(inline.root)
  const typeOne = (q) => {
    T.stopTyping()
    inline.type(q)
    inline.input.focus({ preventScroll: true })
  }
  $$("[data-try]").forEach((b) => (b.onclick = () => typeOne(b.dataset.try)))

  let typing = null, typedOnce = false
  T.stopTyping = () => {
    if (!typing) return
    clearTimeout(typing)
    typing = null
    inline.demo(false)
  }
  T.demoTyping = () => {
    if (typedOnce || T.still() || !T.desk()) return
    typedOnce = true
    inline.demo(true)
    // [what the field holds, how long it stays]
    const steps = [["", 500]]
    const say = (q, rest) => [...q].forEach((c, i) => steps.push([q.slice(0, i + 1), i === q.length - 1 ? rest : c === " " ? 130 : 85]))
    say("12 km to mi", 1500)
    steps.push(["", 350])
    say("fi", 1200)
    const next = () => {
      const s = steps.shift()
      if (!s) return T.stopTyping()
      inline.type(s[0])
      typing = setTimeout(next, s[1])
    }
    typing = setTimeout(next, 320)
  }
  for (const ev of ["pointerdown", "focusin", "keydown"]) home.addEventListener(ev, () => T.stopTyping(), true)

  // ── and over the page from anywhere else
  const overlay = $("#launcher")
  let back = null, over = null
  const shut = () => {
    if (overlay.hidden) return
    overlay.hidden = true
    back?.focus?.({ preventScroll: true })
  }
  T.launcher = (q = "") => {
    T.closeMenus()
    T.closeStack()
    T.reveal()
    if (state.ws === 2 && T.desk()) return typeOne(q)
    back = document.activeElement
    if (!over) {
      over = makeLauncher(shut)
      overlay.append(over.root)
    }
    overlay.hidden = false
    over.type(q)
    over.input.focus({ preventScroll: true })
  }
  overlay.addEventListener("pointerdown", (e) => e.target === overlay && (e.preventDefault(), shut()))
  overlay.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && e.target !== over.input) return shut()
    if (e.key !== "Tab") return
    const f = $$("input, button", overlay)
    e.preventDefault()
    f[(f.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus()
  })
})()
