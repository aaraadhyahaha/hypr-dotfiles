// Shared bits: the page's made-up system state and a few helpers.
const T = (window.T = {})
T.$ = (q, root = document) => root.querySelector(q)
T.$$ = (q, root = document) => [...root.querySelectorAll(q)]
T.el = (tag, cls, html) => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html !== undefined) e.innerHTML = html
  return e
}
T.esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])
T.icon = (name) => `<span class="i" aria-hidden="true">${name}</span>`
T.img = (name) => `<img src="assets/icons/${name}.svg" alt="">`
T.desk = () => document.documentElement.classList.contains("desk")
T.still = () => matchMedia("(prefers-reduced-motion: reduce)").matches
T.narrow = () => matchMedia("(max-width: 640px)").matches
T.REPO = "https://github.com/aaraadhyahaha/hypr-dotfiles"

// the shell's curves (motionTokens.ts)
T.bez = (x1, y1, x2, y2) => (x) => {
  if (x <= 0) return 0
  if (x >= 1) return 1
  let lo = 0, hi = 1, t = x
  const f = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3
  for (let i = 0; i < 20; i++) {
    f(x1, x2, t) < x ? (lo = t) : (hi = t)
    t = (lo + hi) / 2
  }
  return f(y1, y2, t)
}
T.EASE = { std: T.bez(0.25, 0.1, 0.25, 1), in: T.bez(0.32, 0.72, 0, 1), travel: T.bez(0.3, 0, 0.2, 1), opening: T.bez(0.7, 0, 0.2, 1) }
T.CSS = { std: "cubic-bezier(.25,.1,.25,1)", in: "cubic-bezier(.32,.72,0,1)", out: "cubic-bezier(.4,0,1,1)" }
T.ramp = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)))
T.mix = (a, b, t) => a + (b - a) * t

const subs = []
const state = (T.state = {
  wifi: true, bt: true, dnd: false, awake: false, night: false, mic: false, vol: 55, bright: 100,
  output: "Speakers", power: "Balanced", playing: false, track: 0, seek: 74,
  focusLeft: 25 * 60, focusLen: 25 * 60, focusOn: false,
  dockPos: "bottom", dockSize: 48, magnify: true, amount: 150,
  ws: 0, app: "Tacet",
})
T.on = (fn) => subs.push(fn)
T.set = (patch) => {
  const changed = Object.keys(patch).filter((k) => state[k] !== patch[k])
  if (!changed.length) return
  Object.assign(state, patch)
  subs.forEach((fn) => fn(changed))
}

T.TRACKS = [["Slow Tide", "The Paper Boats", 212], ["Low Water", "The Paper Boats", 187], ["Lantern Walk", "Mira Holm", 244]]
T.mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`

// notices wait by the calendar; a toast drops from the clock unless Do Not Disturb is on
T.notices = [
  { app: "Obsidian", icon: "obsidian", title: "Vault synced", body: "Garden notes are up to date." },
  { app: "Clocks", icon: "clocks", title: "Stretch break", body: "You have been sitting for 50 minutes." },
  { app: "Weather", icon: "weather", title: "Clear this evening", body: "Low of 4° tonight, light breeze." },
]
T.notify = (title, body, icon = "system", app = "Tacet") => {
  T.notices.unshift({ app, icon, title, body })
  T.notices.length = Math.min(T.notices.length, 4)
  if (state.dnd) return
  T.toast(title, body, icon)
}
// a toast with no record: the page answering the visitor
T.toast = (title, body, icon = "system") => {
  const box = T.$("#toasts")
  while (box.children.length > 1) box.firstChild.remove()
  const n = T.el("div", "toast", `${T.img(icon)}<div><b>${T.esc(title)}</b><span>${T.esc(body)}</span></div>`)
  box.append(n)
  const go = () => {
    n.classList.add("leaving")
    setTimeout(() => n.remove(), 220)
  }
  n.onclick = go
  setTimeout(go, 3800)
}

// one second tick for everything that shows time
T.ticks = []
setInterval(() => {
  if (state.focusOn) {
    const left = state.focusLeft - 1
    if (left <= 0) {
      T.set({ focusOn: false, focusLeft: state.focusLen })
      T.notify("Timer done", "Time to stand up.", "clocks", "Clocks")
    } else T.set({ focusLeft: left })
  }
  if (state.playing) T.set({ seek: (state.seek + 1) % T.TRACKS[state.track][2] })
  T.ticks.forEach((fn) => fn())
}, 1000)

// a month, Monday first
T.month = (date) => {
  const y = date.getFullYear(), m = date.getMonth(), now = new Date()
  const first = (new Date(y, m, 1).getDay() + 6) % 7
  let html = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => `<span class="dow">${d}</span>`).join("")
  for (let i = 0; i < 42; i++) {
    const d = new Date(y, m, 1 - first + i)
    const cls = d.getMonth() !== m ? "out" : d.toDateString() === now.toDateString() ? "today" : ""
    html += `<span class="${cls}">${d.getDate()}</span>`
  }
  return html
}
